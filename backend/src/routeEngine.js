const supabase = require("./db");

/**
 * Find routes with exactly one interchange.
 *
 * Example:
 * NDLS -> BPL -> SBC
 */
async function findOneTransferRoutes(fromCode, toCode) {
    // --------------------------------------------------
    // 1. Get all stops at origin
    // --------------------------------------------------

    const { data: originStops, error: originError } = await supabase
        .from("train_stops")
        .select(`
            train_number,
            station_code,
            sequence,
            arrival,
            departure,
            journey_day
        `)
        .eq("station_code", fromCode);

    if (originError) {
        throw new Error(originError.message);
    }

    // --------------------------------------------------
    // 2. Get all stops at destination
    // --------------------------------------------------

    const { data: destinationStops, error: destinationError } =
        await supabase
            .from("train_stops")
            .select(`
                train_number,
                station_code,
                sequence,
                arrival,
                departure,
                journey_day
            `)
            .eq("station_code", toCode);

    if (destinationError) {
        throw new Error(destinationError.message);
    }

    if (!originStops?.length || !destinationStops?.length) {
        return [];
    }

    // --------------------------------------------------
    // 3. Create destination lookup
    // --------------------------------------------------

    const destinationMap = new Map();

    for (const stop of destinationStops) {
        if (!destinationMap.has(stop.train_number)) {
            destinationMap.set(stop.train_number, []);
        }

        destinationMap
            .get(stop.train_number)
            .push(stop);
    }

    // --------------------------------------------------
    // 4. Find all possible first-leg trains
    // --------------------------------------------------

    const firstLegs = [];

    for (const origin of originStops) {

        const destinations =
            destinationMap.get(origin.train_number);

        if (!destinations) continue;

        for (const destination of destinations) {

            if (destination.sequence <= origin.sequence) {
                continue;
            }

            firstLegs.push({
                train_number: origin.train_number,

                from_station: fromCode,
                to_station: toCode,

                departure: origin.departure,
                departure_day: origin.journey_day,

                arrival: destination.arrival,
                arrival_day: destination.journey_day,

                from_sequence: origin.sequence,
                to_sequence: destination.sequence
            });
        }
    }

    // --------------------------------------------------
    // 5. Find intermediate stations
    //
    // We get all stations visited by first-leg trains.
    // --------------------------------------------------

    const firstTrainNumbers = [
        ...new Set(
            firstLegs.map(
                leg => leg.train_number
            )
        )
    ];

    if (firstTrainNumbers.length === 0) {
        return [];
    }

    const { data: firstTrainStops, error: firstStopsError } =
        await supabase
            .from("train_stops")
            .select(`
                train_number,
                station_code,
                station_name,
                sequence,
                arrival,
                departure,
                journey_day
            `)
            .in("train_number", firstTrainNumbers);

    if (firstStopsError) {
        throw new Error(firstStopsError.message);
    }

    // --------------------------------------------------
    // 6. Build second-leg candidates
    //
    // We need:
    //
    // origin -> interchange
    // interchange -> destination
    // --------------------------------------------------

    const routes = [];

    for (const firstLeg of firstLegs) {

        if (
            !firstLeg.arrival ||
            firstLeg.arrival_day == null ||
            !firstLeg.departure ||
            firstLeg.departure_day == null
        ) {
            continue;
        }
        const possibleInterchanges =
            firstTrainStops.filter(stop =>
                stop.train_number === firstLeg.train_number &&
                stop.sequence > firstLeg.from_sequence &&
                stop.sequence < firstLeg.to_sequence
            );

        for (const interchange of possibleInterchanges) {

            // ------------------------------------------
            // Find trains from interchange to destination
            // ------------------------------------------

            const { data: secondTrainStops, error } =
                await supabase
                    .from("train_stops")
                    .select(`
                        train_number,
                        station_code,
                        sequence,
                        arrival,
                        departure,
                        journey_day
                    `)
                    .eq("station_code", interchange.station_code);

            if (error) {
                throw new Error(error.message);
            }

            // ------------------------------------------
            // Group possible second trains
            // ------------------------------------------

            for (const secondStart of secondTrainStops) {

                // Can't take the same train as first leg
                if (
                    secondStart.train_number ===
                    firstLeg.train_number
                ) {
                    continue;
                }

                // Need departure after first train arrives
                const arrivalMinutes =
                    getAbsoluteMinutes(
                        firstLeg.arrival_day,
                        firstLeg.arrival
                    );

                const departureMinutes =
                    getAbsoluteMinutes(
                        secondStart.journey_day,
                        secondStart.departure
                    );
                const MIN_CONNECTION_MINUTES = 30;

                if (
                    departureMinutes <
                    arrivalMinutes + MIN_CONNECTION_MINUTES
                ) {
                    continue;
                }

                // --------------------------------------
                // Find destination on second train
                // --------------------------------------

                const { data: secondDestinationStops, error: destError } =
                    await supabase
                        .from("train_stops")
                        .select(`
                            train_number,
                            station_code,
                            sequence,
                            arrival,
                            departure,
                            journey_day
                        `)
                        .eq(
                            "train_number",
                            secondStart.train_number
                        )
                        .eq(
                            "station_code",
                            toCode
                        );

                if (destError) {
                    throw new Error(destError.message);
                }

                for (
                    const secondDestination
                    of secondDestinationStops
                ) {

                    if(
                        !secondDestination.arrival ||
                        secondDestination.journey_day ==  null
                    ) {
                        continue;
                    }

                    if (
                        secondDestination.sequence <=
                        secondStart.sequence
                    ) {
                        continue;
                    }

                    // ----------------------------------
                    // Calculate times
                    // ----------------------------------

                    const totalDeparture =
                        getAbsoluteMinutes(
                            firstLeg.departure_day,
                            firstLeg.departure
                        );

                    const totalArrival =
                        getAbsoluteMinutes(
                            secondDestination.journey_day,
                            secondDestination.arrival
                        );

                    const waiting =
                        departureMinutes -
                        arrivalMinutes;

                    if (
                        totalArrival === null ||
                        totalDeparture === null ||
                        totalArrival <= totalDeparture
                    ) {
                        continue;
                    }

                    const totalDuration =
                        totalArrival -
                        totalDeparture;

                    routes.push({
                        changes: 1,

                        interchange: {
                            station_code:
                                interchange.station_code,

                            station_name:
                                interchange.station_name
                        },

                        waiting_minutes: waiting,

                        total_duration_minutes:
                            totalDuration,

                        legs: [
                            {
                                train_number:
                                    firstLeg.train_number,

                                from: fromCode,

                                to:
                                    interchange.station_code,

                                departure:
                                    firstLeg.departure,

                                departure_day:
                                    firstLeg.departure_day,

                                arrival:
                                    interchange.arrival,

                                arrival_day:
                                    interchange.journey_day
                            },

                            {
                                train_number:
                                    secondStart.train_number,

                                from:
                                    interchange.station_code,

                                to: toCode,

                                departure:
                                    secondStart.departure,

                                departure_day:
                                    secondStart.journey_day,

                                arrival:
                                    secondDestination.arrival,

                                arrival_day:
                                    secondDestination.journey_day
                            }
                        ]
                    });
                }
            }
        }
    }

    // --------------------------------------------------
    // Remove duplicate routes
    // --------------------------------------------------

    const unique = new Map();

    for (const route of routes) {

        const key = [
            route.legs[0].train_number,
            route.interchange.station_code,
            route.legs[1].train_number,
            route.legs[0].departure_day,
            route.legs[1].departure_day
        ].join("-");

        if (!unique.has(key)) {
            unique.set(key, route);
        }
    }

    return Array.from(unique.values());
}


/**
 * Convert journey day + time
 * into absolute minutes.
 */
function getAbsoluteMinutes(day, time) {

    if (!time) {
        return null;
    }

    const [hours, minutes, seconds = 0] =
        time.split(":").map(Number);

    return (
        ((day - 1) * 24 * 60) +
        (hours * 60) +
        minutes +
        Math.floor(seconds / 60)
    );
}


module.exports = {
    findOneTransferRoutes
};