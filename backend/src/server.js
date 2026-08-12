require("dotenv").config();

const express = require("express");
const cors = require("cors");

const supabase = require("./db");

const {
    findOneTransferRoutes
} = require("./routeEngine");
const app = express();

app.use(cors());
app.use(express.json());


// Health check
app.get("/api/health", (req, res) => {
    res.json({
        success: true,
        message: "RouteFind backend is running"
    });
});


// Database test
app.get("/api/db-test", async (req, res) => {
    try {
        const { data, error } = await supabase
            .from("stations")
            .select("station_code, station_name")
            .limit(5);

        if (error) {
            console.error(error);

            return res.status(500).json({
                success: false,
                error: error.message
            });
        }

        res.json({
            success: true,
            count: data.length,
            stations: data
        });

    } catch (error) {
        console.error(error);

        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

// Station search
app.get("/api/stations/search", async (req, res) => {
    try {
        const query = req.query.q;

        if (!query || query.trim().length < 2) {
            return res.status(400).json({
                success: false,
                message: "Please provide at least 2 characters"
            });
        }

        const { data, error } = await supabase
            .from("stations")
            .select("station_code, station_name")
            .or(
                `station_name.ilike.%${query}%,station_code.ilike.%${query}%`
            )
            .order("station_name")
            .limit(20);

        if (error) {
            console.error(error);

            return res.status(500).json({
                success: false,
                error: error.message
            });
        }

        res.json({
            success: true,
            count: data.length,
            stations: data
        });

    } catch (error) {
        console.error(error);

        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

app.get("/api/routes", async (req, res) => {
    try {
        const { from, to,date } = req.query;

        if (!from || !to || !date) {
            return res.status(400).json({
                success: false,
                message: "from, to, and date are required"
            });
        }

        const fromCode = from.trim().toUpperCase();
        const toCode = to.trim().toUpperCase();
        const travelDate = date;

        if (fromCode === toCode) {
            return res.status(400).json({
                success: false,
                message: "From and To cannot be the same"
            });
        }

        const { data, error } = await supabase.rpc(
            "find_best_routes",
            {
                p_from: fromCode,
                p_to: toCode,
                p_travel_date: travelDate,
                p_limit: 10
            }
        );

        if (error) {
            console.error("Route RPC error:", error);

            return res.status(500).json({
                success: false,
                error: error.message
            });
        }

        const routes = data || [];

        res.json({
            success: true,
            from: fromCode,
            to: toCode,
            count: routes.length,
            routes
        });

    } catch (error) {
        console.error("Route API error:", error);

        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

app.get("/api/journey", async (req, res) => {
    try {
        const {
            train1,
            train2,
            from,
            interchange,
            to
        } = req.query;

        if (!train1 || !from || !to) {
            return res.status(400).json({
                success: false,
                message: "train1, from and to are required"
            });
        }

        const trainNumbers = train2
            ? [train1, train2]
            : [train1];

        /*
         * ONE Supabase query for both trains
         */
        const { data, error } = await supabase
            .from("train_route_stops")
            .select(`
                train_number,
                station_code,
                station_name,
                sequence,
                arrival,
                departure,
                journey_day
            `)
            .in("train_number", trainNumbers)
            .order("train_number")
            .order("sequence");

        if (error) {
            throw error;
        }

        const buildLeg = (
            trainNumber,
            startCode,
            endCode
        ) => {
            const stops = data.filter(
                stop => stop.train_number === trainNumber
            );

            const startIndex = stops.findIndex(
                stop => stop.station_code === startCode
            );

            const endIndex = stops.findIndex(
                stop =>
                    stop.station_code === endCode &&
                    stop.sequence > stops[startIndex]?.sequence
            );

            if (startIndex === -1 || endIndex === -1) {
                return [];
            }

            return stops.slice(startIndex, endIndex + 1);
        };

        const firstLeg = buildLeg(
            train1,
            from.toUpperCase(),
            interchange
                ? interchange.toUpperCase()
                : to.toUpperCase()
        );

        let secondLeg = [];

        if (train2 && interchange) {
            secondLeg = buildLeg(
                train2,
                interchange.toUpperCase(),
                to.toUpperCase()
            );
        }

        return res.json({
            success: true,
            train1,
            train2: train2 || null,
            firstLeg,
            secondLeg
        });

    } catch (error) {
        console.error("Journey API error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to load journey"
        });
    }
});

// Find direct trains between two stations
app.get("/api/trains/direct", async (req, res) => {
    try {
        const { from, to } = req.query;

        if (!from || !to) {
            return res.status(400).json({
                success: false,
                message: "Both 'from' and 'to' station codes are required"
            });
        }

        const fromCode = from.trim().toUpperCase();
        const toCode = to.trim().toUpperCase();

        if (fromCode === toCode) {
            return res.status(400).json({
                success: false,
                message: "Origin and destination cannot be the same"
            });
        }

        // Get all occurrences of the origin station
        const { data: fromStops, error: fromError } = await supabase
            .from("train_stops")
            .select(`
                train_number,
                sequence,
                departure,
                journey_day
            `)
            .eq("station_code", fromCode);

        if (fromError) {
            console.error(fromError);

            return res.status(500).json({
                success: false,
                error: fromError.message
            });
        }

        if (!fromStops || fromStops.length === 0) {
            return res.json({
                success: true,
                count: 0,
                trains: []
            });
        }

        // Get all occurrences of destination station
        const { data: toStops, error: toError } = await supabase
            .from("train_stops")
            .select(`
                train_number,
                sequence,
                arrival,
                journey_day
            `)
            .eq("station_code", toCode);

        if (toError) {
            console.error(toError);

            return res.status(500).json({
                success: false,
                error: toError.message
            });
        }

        // Create destination lookup by train
        const destinationMap = new Map();

        for (const stop of toStops) {
            if (!destinationMap.has(stop.train_number)) {
                destinationMap.set(stop.train_number, []);
            }

            destinationMap.get(stop.train_number).push(stop);
        }

        // Find valid direct trains
        const validTrains = [];

        for (const fromStop of fromStops) {
            const destinations = destinationMap.get(fromStop.train_number);

            if (!destinations) {
                continue;
            }

            for (const toStop of destinations) {

                // Destination must occur AFTER origin
                if (toStop.sequence <= fromStop.sequence) {
                    continue;
                }

                const days =
                    toStop.journey_day - fromStop.journey_day;

                validTrains.push({
                    train_number: fromStop.train_number,
                    departure: fromStop.departure,
                    departure_day: fromStop.journey_day,
                    arrival: toStop.arrival,
                    arrival_day: toStop.journey_day,
                    journey_days: days
                });
            }
        }

        // Remove duplicate combinations
        const unique = new Map();

        for (const train of validTrains) {
            const key = [
                train.train_number,
                train.departure_day,
                train.departure,
                train.arrival_day,
                train.arrival
            ].join("-");

            unique.set(key, train);
        }

        const uniqueTrains = Array.from(unique.values());

        // Get train metadata
        const trainNumbers = [
            ...new Set(uniqueTrains.map(t => t.train_number))
        ];

        let trainMetadata = [];

        if (trainNumbers.length > 0) {
            const { data, error } = await supabase
                .from("trains")
                .select(`
                    train_number,
                    train_name,
                    source,
                    destination,
                    distance,
                    total_time
                `)
                .in("train_number", trainNumbers);

            if (error) {
                console.error(error);

                return res.status(500).json({
                    success: false,
                    error: error.message
                });
            }

            trainMetadata = data || [];
        }

        const metadataMap = new Map(
            trainMetadata.map(train => [
                train.train_number,
                train
            ])
        );

        const result = uniqueTrains.map(train => ({
            ...train,
            ...(metadataMap.get(train.train_number) || {})
        }));

        res.json({
            success: true,
            from: fromCode,
            to: toCode,
            count: result.length,
            trains: result
        });

    } catch (error) {
        console.error(error);

        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

// Find one-transfer routes
app.get("/api/routes/one-transfer", async (req, res) => {

    try {

        const { from, to } = req.query;

        if (!from || !to) {

            return res.status(400).json({
                success: false,
                message:
                    "Both 'from' and 'to' station codes are required"
            });
        }

        const fromCode =
            from.trim().toUpperCase();

        const toCode =
            to.trim().toUpperCase();

        if (fromCode === toCode) {

            return res.status(400).json({
                success: false,
                message:
                    "Origin and destination cannot be the same"
            });
        }

        console.log(
            `Searching one-transfer routes: ${fromCode} -> ${toCode}`
        );

        const routes =
            await findOneTransferRoutes(
                fromCode,
                toCode
            );

        res.json({
            success: true,

            from: fromCode,

            to: toCode,

            count: routes.length,

            routes
        });

    } catch (error) {

        console.error(error);

        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

app.get("/api/railradar/train/:number", async (req, res) => {
    try {
        const trainNumber = req.params.number;

        const response = await fetch(
            `https://api.railradar.in/v1/legacy/trains/${trainNumber}?dataType=static`,
            {
                headers: {
                    Authorization:
                        `Bearer ${process.env.RAILRADAR_API_KEY}`
                }
            }
        );

        const data = await response.json();

        res.status(response.status).json(data);

    } catch (error) {
        console.error("RailRadar error:", error);

        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {
    console.log(`RouteFind server running on port ${PORT}`);
});