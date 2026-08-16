/**
 * Embedded railway dataset.
 *
 * This makes the app fully self-contained so it can run without an external
 * database. The routing engine is written against this data layer, so it can
 * later be swapped for a live feed (e.g. Supabase / IRCTC / RailRadar) without
 * changing the engine.
 *
 * Conventions:
 *  - `days`  : array of weekdays a train runs, 0 = Sunday ... 6 = Saturday.
 *  - stop.day: journey day relative to the train's *source* (1 = departure day).
 *  - stop.arr: arrival time "HH:MM" (null at source), stop.dep: departure (null at end).
 *  - stop.km : cumulative distance from the train's source (used for fare estimates).
 */

const stations = [
  // ---- Delhi NCR ----
  { code: "NDLS", name: "New Delhi", city: "Delhi", state: "Delhi", lat: 28.6428, lng: 77.2194, oldCodes: [], renamedFrom: null },
  { code: "NZM",  name: "Hazrat Nizamuddin", city: "Delhi", state: "Delhi", lat: 28.5880, lng: 77.2537, oldCodes: [], renamedFrom: null },
  { code: "ANVT", name: "Anand Vihar Terminal", city: "Delhi", state: "Delhi", lat: 28.6528, lng: 77.3133, oldCodes: [], renamedFrom: null },
  { code: "DEC",  name: "Delhi Cantonment", city: "Delhi", state: "Delhi", lat: 28.6108, lng: 77.1158, oldCodes: [], renamedFrom: null },
  { code: "DSJ",  name: "Delhi Sarai Rohilla", city: "Delhi", state: "Delhi", lat: 28.6635, lng: 77.1862, oldCodes: [], renamedFrom: null },
  { code: "DLI",  name: "Old Delhi Junction", city: "Delhi", state: "Delhi", lat: 28.6619, lng: 77.2288, oldCodes: [], renamedFrom: "Delhi" },

  // ---- Uttar Pradesh / Madhya Pradesh ----
  { code: "MTJ",  name: "Mathura Junction", city: "Mathura", state: "Uttar Pradesh", lat: 27.4924, lng: 77.6737, oldCodes: [], renamedFrom: null },
  { code: "AGC",  name: "Agra Cantt", city: "Agra", state: "Uttar Pradesh", lat: 27.1578, lng: 77.9905, oldCodes: [], renamedFrom: null },
  { code: "CNB",  name: "Kanpur Central", city: "Kanpur", state: "Uttar Pradesh", lat: 26.4543, lng: 80.3316, oldCodes: [], renamedFrom: null },
  { code: "LKO",  name: "Lucknow Charbagh", city: "Lucknow", state: "Uttar Pradesh", lat: 26.8306, lng: 80.9232, oldCodes: [], renamedFrom: "Lucknow" },
  { code: "PRYJ", name: "Prayagraj Junction", city: "Prayagraj", state: "Uttar Pradesh", lat: 25.4414, lng: 81.8306, oldCodes: ["ALD"], renamedFrom: "Allahabad" },
  { code: "JHS",  name: "Jhansi Junction", city: "Jhansi", state: "Uttar Pradesh", lat: 25.4444, lng: 78.5682, oldCodes: [], renamedFrom: null },
  { code: "BPL",  name: "Bhopal Junction", city: "Bhopal", state: "Madhya Pradesh", lat: 23.2670, lng: 77.4026, oldCodes: [], renamedFrom: null },
  { code: "ET",   name: "Itarsi Junction", city: "Itarsi", state: "Madhya Pradesh", lat: 22.6134, lng: 77.7580, oldCodes: [], renamedFrom: null },
  { code: "JBP",  name: "Jabalpur Junction", city: "Jabalpur", state: "Madhya Pradesh", lat: 23.1637, lng: 79.9362, oldCodes: [], renamedFrom: null },
  { code: "NGP",  name: "Nagpur Junction", city: "Nagpur", state: "Maharashtra", lat: 21.1458, lng: 79.0882, oldCodes: [], renamedFrom: null },

  // ---- Rajasthan / Gujarat ----
  { code: "JP",   name: "Jaipur Junction", city: "Jaipur", state: "Rajasthan", lat: 26.9157, lng: 75.8189, oldCodes: [], renamedFrom: null },
  { code: "AII",  name: "Ajmer Junction", city: "Ajmer", state: "Rajasthan", lat: 26.4556, lng: 74.6434, oldCodes: [], renamedFrom: null },
  { code: "KOTA", name: "Kota Junction", city: "Kota", state: "Rajasthan", lat: 25.2138, lng: 75.8648, oldCodes: [], renamedFrom: null },
  { code: "ADI",  name: "Ahmedabad Junction", city: "Ahmedabad", state: "Gujarat", lat: 23.0225, lng: 72.5714, oldCodes: [], renamedFrom: null },
  { code: "BRC",  name: "Vadodara Junction", city: "Vadodara", state: "Gujarat", lat: 22.3072, lng: 73.1812, oldCodes: [], renamedFrom: null },
  { code: "ST",   name: "Surat", city: "Surat", state: "Gujarat", lat: 21.1702, lng: 72.8311, oldCodes: [], renamedFrom: null },

  // ---- Mumbai ----
  { code: "CSMT", name: "Chhatrapati Shivaji Maharaj Terminus", city: "Mumbai", state: "Maharashtra", lat: 18.9402, lng: 72.8357, oldCodes: ["CSTM", "VT"], renamedFrom: "Victoria Terminus" },
  { code: "MMCT", name: "Mumbai Central", city: "Mumbai", state: "Maharashtra", lat: 18.9699, lng: 72.8194, oldCodes: ["BCT"], renamedFrom: "Bombay Central" },
  { code: "BDTS", name: "Bandra Terminus", city: "Mumbai", state: "Maharashtra", lat: 19.0648, lng: 72.8410, oldCodes: [], renamedFrom: null },
  { code: "LTT",  name: "Lokmanya Tilak Terminus", city: "Mumbai", state: "Maharashtra", lat: 19.0656, lng: 72.8898, oldCodes: [], renamedFrom: "Kurla Terminus" },
  { code: "DR",   name: "Dadar", city: "Mumbai", state: "Maharashtra", lat: 19.0176, lng: 72.8432, oldCodes: [], renamedFrom: null },
  { code: "PNVL", name: "Panvel", city: "Mumbai", state: "Maharashtra", lat: 18.9894, lng: 73.1175, oldCodes: [], renamedFrom: null },

  // ---- Pune / Solapur ----
  { code: "PUNE", name: "Pune Junction", city: "Pune", state: "Maharashtra", lat: 18.5295, lng: 73.8746, oldCodes: [], renamedFrom: null },
  { code: "DD",   name: "Daund Junction", city: "Daund", state: "Maharashtra", lat: 18.4607, lng: 74.5820, oldCodes: [], renamedFrom: null },
  { code: "SUR",  name: "Solapur", city: "Solapur", state: "Maharashtra", lat: 17.6599, lng: 75.9064, oldCodes: [], renamedFrom: null },

  // ---- Karnataka / Andhra ----
  { code: "WADI", name: "Wadi Junction", city: "Wadi", state: "Karnataka", lat: 17.0560, lng: 76.9910, oldCodes: [], renamedFrom: null },
  { code: "RC",   name: "Raichur", city: "Raichur", state: "Karnataka", lat: 16.2076, lng: 77.3463, oldCodes: [], renamedFrom: null },
  { code: "GTL",  name: "Guntakal Junction", city: "Guntakal", state: "Andhra Pradesh", lat: 15.1671, lng: 77.3752, oldCodes: [], renamedFrom: null },
  { code: "DMM",  name: "Dharmavaram Junction", city: "Dharmavaram", state: "Andhra Pradesh", lat: 14.4092, lng: 77.7140, oldCodes: [], renamedFrom: null },
  { code: "HUP",  name: "Hindupur", city: "Hindupur", state: "Andhra Pradesh", lat: 13.8284, lng: 77.4932, oldCodes: [], renamedFrom: null },

  // ---- Bengaluru ----
  { code: "SBC",  name: "KSR Bengaluru City Junction", city: "Bengaluru", state: "Karnataka", lat: 12.9770, lng: 77.5688, oldCodes: [], renamedFrom: "Bangalore City" },
  { code: "YPR",  name: "Yesvantpur Junction", city: "Bengaluru", state: "Karnataka", lat: 13.0226, lng: 77.5504, oldCodes: [], renamedFrom: null },
  { code: "BNC",  name: "Bengaluru Cantonment", city: "Bengaluru", state: "Karnataka", lat: 12.9935, lng: 77.6138, oldCodes: [], renamedFrom: "Bangalore Cantt" },
  { code: "SMVB", name: "Sir M. Visvesvaraya Terminal", city: "Bengaluru", state: "Karnataka", lat: 12.9610, lng: 77.6468, oldCodes: [], renamedFrom: null },

  // ---- Chennai ----
  { code: "MAS",  name: "MGR Chennai Central", city: "Chennai", state: "Tamil Nadu", lat: 13.0827, lng: 80.2752, oldCodes: [], renamedFrom: "Chennai Central" },
  { code: "MS",   name: "Chennai Egmore", city: "Chennai", state: "Tamil Nadu", lat: 13.0789, lng: 80.2606, oldCodes: [], renamedFrom: null },
  { code: "KPD",  name: "Katpadi Junction", city: "Vellore", state: "Tamil Nadu", lat: 12.9788, lng: 79.1380, oldCodes: [], renamedFrom: null },

  // ---- Hyderabad ----
  { code: "SC",   name: "Secunderabad Junction", city: "Hyderabad", state: "Telangana", lat: 17.4341, lng: 78.5015, oldCodes: [], renamedFrom: null },
  { code: "HYB",  name: "Hyderabad Deccan", city: "Hyderabad", state: "Telangana", lat: 17.3928, lng: 78.4678, oldCodes: [], renamedFrom: null },
  { code: "KCG",  name: "Kacheguda", city: "Hyderabad", state: "Telangana", lat: 17.3893, lng: 78.4997, oldCodes: [], renamedFrom: null },

  // ---- Andhra / Telangana trunk ----
  { code: "BZA",  name: "Vijayawada Junction", city: "Vijayawada", state: "Andhra Pradesh", lat: 16.5186, lng: 80.6308, oldCodes: [], renamedFrom: null },
  { code: "WL",   name: "Warangal", city: "Warangal", state: "Telangana", lat: 17.9724, lng: 79.6015, oldCodes: [], renamedFrom: null },
  { code: "KZJ",  name: "Kazipet Junction", city: "Warangal", state: "Telangana", lat: 18.0410, lng: 79.5112, oldCodes: [], renamedFrom: null },
];

// Fares: ₹/km by train class (estimate only).
const FARES = {
  Rajdhani: 1.15,
  Shatabdi: 1.05,
  Duronto: 1.1,
  Superfast: 0.55,
  Express: 0.45,
  Mail: 0.45,
};

const trains = [
  { number: "12627", name: "Karnataka Express", type: "Superfast", source: "SBC", destination: "NDLS", days: [0,1,2,3,4,5,6], avgDelayMin: 25 },
  { number: "12628", name: "Karnataka Express", type: "Superfast", source: "NDLS", destination: "SBC", days: [0,1,2,3,4,5,6], avgDelayMin: 25 },
  { number: "22691", name: "Bengaluru Rajdhani Express", type: "Rajdhani", source: "SBC", destination: "NZM", days: [0,1,2,4,5,6], avgDelayMin: 12 },
  { number: "22692", name: "Bengaluru Rajdhani Express", type: "Rajdhani", source: "NZM", destination: "SBC", days: [0,1,2,4,5,6], avgDelayMin: 12 },
  { number: "12951", name: "Mumbai Rajdhani Express", type: "Rajdhani", source: "MMCT", destination: "NDLS", days: [0,1,2,3,4,5,6], avgDelayMin: 10 },
  { number: "12952", name: "Mumbai Rajdhani Express", type: "Rajdhani", source: "NDLS", destination: "MMCT", days: [0,1,2,3,4,5,6], avgDelayMin: 10 },
  { number: "12953", name: "August Kranti Rajdhani Express", type: "Rajdhani", source: "MMCT", destination: "NZM", days: [0,1,2,3,4,5,6], avgDelayMin: 14 },
  { number: "12954", name: "August Kranti Rajdhani Express", type: "Rajdhani", source: "NZM", destination: "MMCT", days: [0,1,2,3,4,5,6], avgDelayMin: 14 },
  { number: "12001", name: "Bhopal Shatabdi Express", type: "Shatabdi", source: "NDLS", destination: "BPL", days: [0,1,2,3,4,5,6], avgDelayMin: 8 },
  { number: "12002", name: "Bhopal Shatabdi Express", type: "Shatabdi", source: "BPL", destination: "NDLS", days: [0,1,2,3,4,5,6], avgDelayMin: 8 },
  { number: "12433", name: "Chennai Rajdhani Express", type: "Rajdhani", source: "MAS", destination: "NZM", days: [0,1,2,3,4,5,6], avgDelayMin: 12 },
  { number: "12434", name: "Chennai Rajdhani Express", type: "Rajdhani", source: "NZM", destination: "MAS", days: [0,1,2,3,4,5,6], avgDelayMin: 12 },
  { number: "12723", name: "Telangana Express", type: "Superfast", source: "HYB", destination: "NDLS", days: [0,1,2,3,4,5,6], avgDelayMin: 22 },
  { number: "12724", name: "Telangana Express", type: "Superfast", source: "NDLS", destination: "HYB", days: [0,1,2,3,4,5,6], avgDelayMin: 22 },
  { number: "12957", name: "Swarna Jayanti Rajdhani Express", type: "Rajdhani", source: "ADI", destination: "NDLS", days: [0,1,2,3,4,5,6], avgDelayMin: 12 },
  { number: "12958", name: "Swarna Jayanti Rajdhani Express", type: "Rajdhani", source: "NDLS", destination: "ADI", days: [0,1,2,3,4,5,6], avgDelayMin: 12 },
  { number: "12615", name: "Grand Trunk Express", type: "Express", source: "MAS", destination: "NDLS", days: [0,1,2,3,4,5,6], avgDelayMin: 40 },
  { number: "12616", name: "Grand Trunk Express", type: "Express", source: "NDLS", destination: "MAS", days: [0,1,2,3,4,5,6], avgDelayMin: 40 },
  { number: "12213", name: "Yesvantpur Duronto Express", type: "Duronto", source: "YPR", destination: "NDLS", days: [0,2,4], avgDelayMin: 15 },
  { number: "12214", name: "Yesvantpur Duronto Express", type: "Duronto", source: "NDLS", destination: "YPR", days: [0,2,4], avgDelayMin: 15 },
  { number: "11301", name: "Udyan Express", type: "Express", source: "CSMT", destination: "SBC", days: [0,1,2,3,4,5,6], avgDelayMin: 35 },
  { number: "11302", name: "Udyan Express", type: "Express", source: "SBC", destination: "CSMT", days: [0,1,2,3,4,5,6], avgDelayMin: 35 },
  { number: "12629", name: "Sampark Kranti Express", type: "Superfast", source: "YPR", destination: "NZM", days: [0,1,2,3,4,5,6], avgDelayMin: 28 },
  { number: "12630", name: "Sampark Kranti Express", type: "Superfast", source: "NZM", destination: "YPR", days: [0,1,2,3,4,5,6], avgDelayMin: 28 },
  { number: "12901", name: "Gujarat Mail", type: "Mail", source: "ADI", destination: "MMCT", days: [0,1,2,3,4,5,6], avgDelayMin: 30 },
  { number: "12902", name: "Gujarat Mail", type: "Mail", source: "MMCT", destination: "ADI", days: [0,1,2,3,4,5,6], avgDelayMin: 30 },
  { number: "12007", name: "Bengaluru Shatabdi Express", type: "Shatabdi", source: "MAS", destination: "SBC", days: [0,1,2,3,4,5,6], avgDelayMin: 8 },
  { number: "12008", name: "Bengaluru Shatabdi Express", type: "Shatabdi", source: "SBC", destination: "MAS", days: [0,1,2,3,4,5,6], avgDelayMin: 8 },
];

// schedule[number] = [{ code, arr, dep, day, km }]
const schedule = {
  "12627": [
    { code: "SBC", arr: null, dep: "19:20", day: 1, km: 0 },
    { code: "BNC", arr: "19:32", dep: "19:34", day: 1, km: 5 },
    { code: "HUP", arr: "21:04", dep: "21:06", day: 1, km: 95 },
    { code: "DMM", arr: "22:28", dep: "22:30", day: 1, km: 175 },
    { code: "GTL", arr: "00:05", dep: "00:10", day: 2, km: 275 },
    { code: "RC", arr: "01:38", dep: "01:40", day: 2, km: 360 },
    { code: "WADI", arr: "04:00", dep: "04:05", day: 2, km: 470 },
    { code: "SUR", arr: "07:15", dep: "07:20", day: 2, km: 620 },
    { code: "DD", arr: "09:30", dep: "09:32", day: 2, km: 720 },
    { code: "PUNE", arr: "11:40", dep: "11:45", day: 2, km: 795 },
    { code: "ET", arr: "21:50", dep: "21:55", day: 2, km: 1430 },
    { code: "BPL", arr: "23:30", dep: "23:40", day: 2, km: 1520 },
    { code: "JHS", arr: "03:15", dep: "03:25", day: 3, km: 1810 },
    { code: "AGC", arr: "06:30", dep: "06:35", day: 3, km: 2025 },
    { code: "MTJ", arr: "07:25", dep: "07:27", day: 3, km: 2075 },
    { code: "NDLS", arr: "09:50", dep: null, day: 3, km: 2210 },
  ],
  "12628": [
    { code: "NDLS", arr: null, dep: "21:10", day: 1, km: 0 },
    { code: "MTJ", arr: "23:00", dep: "23:02", day: 1, km: 135 },
    { code: "AGC", arr: "00:28", dep: "00:30", day: 2, km: 185 },
    { code: "JHS", arr: "03:45", dep: "03:55", day: 2, km: 400 },
    { code: "BPL", arr: "06:15", dep: "06:25", day: 2, km: 690 },
    { code: "ET", arr: "08:10", dep: "08:15", day: 2, km: 780 },
    { code: "PUNE", arr: "17:50", dep: "17:55", day: 2, km: 1415 },
    { code: "DD", arr: "19:05", dep: "19:07", day: 2, km: 1490 },
    { code: "SUR", arr: "21:15", dep: "21:20", day: 2, km: 1590 },
    { code: "WADI", arr: "00:10", dep: "00:15", day: 3, km: 1740 },
    { code: "RC", arr: "02:10", dep: "02:12", day: 3, km: 1850 },
    { code: "GTL", arr: "04:20", dep: "04:25", day: 3, km: 1935 },
    { code: "DMM", arr: "06:40", dep: "06:42", day: 3, km: 2035 },
    { code: "HUP", arr: "07:55", dep: "07:57", day: 3, km: 2115 },
    { code: "SBC", arr: "09:20", dep: null, day: 3, km: 2210 },
  ],
  "22691": [
    { code: "SBC", arr: null, dep: "20:00", day: 1, km: 0 },
    { code: "DMM", arr: "22:40", dep: "22:45", day: 1, km: 175 },
    { code: "GTL", arr: "00:15", dep: "00:20", day: 2, km: 275 },
    { code: "NGP", arr: "09:10", dep: "09:20", day: 2, km: 1140 },
    { code: "BPL", arr: "15:30", dep: "15:40", day: 2, km: 1530 },
    { code: "AGC", arr: "22:35", dep: "22:40", day: 2, km: 2040 },
    { code: "NZM", arr: "01:55", dep: null, day: 3, km: 2220 },
  ],
  "22692": [
    { code: "NZM", arr: null, dep: "20:45", day: 1, km: 0 },
    { code: "AGC", arr: "23:10", dep: "23:15", day: 1, km: 180 },
    { code: "BPL", arr: "06:05", dep: "06:15", day: 2, km: 690 },
    { code: "NGP", arr: "12:10", dep: "12:20", day: 2, km: 1080 },
    { code: "GTL", arr: "21:00", dep: "21:05", day: 2, km: 1945 },
    { code: "DMM", arr: "22:28", dep: "22:30", day: 2, km: 2045 },
    { code: "SBC", arr: "01:30", dep: null, day: 3, km: 2220 },
  ],
  "12951": [
    { code: "MMCT", arr: null, dep: "17:00", day: 1, km: 0 },
    { code: "BRC", arr: "20:35", dep: "20:40", day: 1, km: 390 },
    { code: "ST", arr: "22:20", dep: "22:25", day: 1, km: 525 },
    { code: "KOTA", arr: "05:10", dep: "05:20", day: 2, km: 1000 },
    { code: "NZM", arr: "11:20", dep: "11:25", day: 2, km: 1470 },
    { code: "NDLS", arr: "12:10", dep: null, day: 2, km: 1480 },
  ],
  "12952": [
    { code: "NDLS", arr: null, dep: "16:25", day: 1, km: 0 },
    { code: "NZM", arr: "16:43", dep: "16:45", day: 1, km: 10 },
    { code: "KOTA", arr: "22:30", dep: "22:40", day: 1, km: 480 },
    { code: "ST", arr: "05:20", dep: "05:25", day: 2, km: 955 },
    { code: "BRC", arr: "07:10", dep: "07:15", day: 2, km: 1090 },
    { code: "MMCT", arr: "11:20", dep: null, day: 2, km: 1480 },
  ],
  "12953": [
    { code: "MMCT", arr: null, dep: "17:40", day: 1, km: 0 },
    { code: "BRC", arr: "20:50", dep: "20:55", day: 1, km: 390 },
    { code: "ST", arr: "22:35", dep: "22:40", day: 1, km: 525 },
    { code: "KOTA", arr: "04:55", dep: "05:05", day: 2, km: 1000 },
    { code: "NZM", arr: "10:55", dep: null, day: 2, km: 1470 },
  ],
  "12954": [
    { code: "NZM", arr: null, dep: "17:15", day: 1, km: 0 },
    { code: "KOTA", arr: "23:40", dep: "23:50", day: 1, km: 470 },
    { code: "ST", arr: "05:30", dep: "05:35", day: 2, km: 945 },
    { code: "BRC", arr: "07:20", dep: "07:25", day: 2, km: 1080 },
    { code: "MMCT", arr: "11:35", dep: null, day: 2, km: 1470 },
  ],
  "12001": [
    { code: "NDLS", arr: null, dep: "06:00", day: 1, km: 0 },
    { code: "MTJ", arr: "07:35", dep: "07:37", day: 1, km: 135 },
    { code: "AGC", arr: "08:02", dep: "08:04", day: 1, km: 185 },
    { code: "JHS", arr: "10:40", dep: "10:42", day: 1, km: 400 },
    { code: "BPL", arr: "14:15", dep: null, day: 1, km: 690 },
  ],
  "12002": [
    { code: "BPL", arr: null, dep: "15:00", day: 1, km: 0 },
    { code: "JHS", arr: "18:30", dep: "18:32", day: 1, km: 290 },
    { code: "AGC", arr: "21:25", dep: "21:27", day: 1, km: 505 },
    { code: "MTJ", arr: "22:00", dep: "22:02", day: 1, km: 555 },
    { code: "NDLS", arr: "23:30", dep: null, day: 1, km: 690 },
  ],
  "12433": [
    { code: "MAS", arr: null, dep: "06:05", day: 1, km: 0 },
    { code: "BZA", arr: "12:40", dep: "12:50", day: 1, km: 430 },
    { code: "WL", arr: "15:30", dep: "15:35", day: 1, km: 640 },
    { code: "NGP", arr: "21:40", dep: "21:50", day: 1, km: 1060 },
    { code: "BPL", arr: "03:15", dep: "03:25", day: 2, km: 1450 },
    { code: "AGC", arr: "10:20", dep: "10:25", day: 2, km: 1960 },
    { code: "NZM", arr: "13:30", dep: null, day: 2, km: 2140 },
  ],
  "12434": [
    { code: "NZM", arr: null, dep: "15:45", day: 1, km: 0 },
    { code: "AGC", arr: "18:10", dep: "18:15", day: 1, km: 180 },
    { code: "BPL", arr: "22:25", dep: "22:35", day: 1, km: 690 },
    { code: "NGP", arr: "04:10", dep: "04:20", day: 2, km: 1080 },
    { code: "WL", arr: "10:40", dep: "10:45", day: 2, km: 1500 },
    { code: "BZA", arr: "13:40", dep: "13:50", day: 2, km: 1710 },
    { code: "MAS", arr: "20:40", dep: null, day: 2, km: 2140 },
  ],
  "12723": [
    { code: "HYB", arr: null, dep: "06:25", day: 1, km: 0 },
    { code: "KZJ", arr: "08:18", dep: "08:20", day: 1, km: 130 },
    { code: "WL", arr: "09:20", dep: "09:22", day: 1, km: 160 },
    { code: "NGP", arr: "15:50", dep: "16:00", day: 1, km: 570 },
    { code: "ET", arr: "20:50", dep: "21:00", day: 1, km: 860 },
    { code: "BPL", arr: "22:30", dep: "22:40", day: 1, km: 950 },
    { code: "AGC", arr: "05:00", dep: "05:05", day: 2, km: 1460 },
    { code: "NDLS", arr: "08:30", dep: null, day: 2, km: 1650 },
  ],
  "12724": [
    { code: "NDLS", arr: null, dep: "16:00", day: 1, km: 0 },
    { code: "AGC", arr: "19:20", dep: "19:25", day: 1, km: 190 },
    { code: "BPL", arr: "01:50", dep: "02:00", day: 2, km: 700 },
    { code: "ET", arr: "03:40", dep: "03:50", day: 2, km: 790 },
    { code: "NGP", arr: "09:20", dep: "09:30", day: 2, km: 1080 },
    { code: "WL", arr: "16:10", dep: "16:15", day: 2, km: 1490 },
    { code: "KZJ", arr: "17:28", dep: "17:30", day: 2, km: 1520 },
    { code: "HYB", arr: "19:50", dep: null, day: 2, km: 1650 },
  ],
  "12957": [
    { code: "ADI", arr: null, dep: "17:40", day: 1, km: 0 },
    { code: "AII", arr: "23:05", dep: "23:10", day: 1, km: 490 },
    { code: "JP", arr: "03:20", dep: "03:30", day: 2, km: 610 },
    { code: "NDLS", arr: "08:05", dep: null, day: 2, km: 915 },
  ],
  "12958": [
    { code: "NDLS", arr: null, dep: "19:55", day: 1, km: 0 },
    { code: "JP", arr: "00:10", dep: "00:20", day: 2, km: 305 },
    { code: "AII", arr: "04:25", dep: "04:30", day: 2, km: 425 },
    { code: "ADI", arr: "10:00", dep: null, day: 2, km: 915 },
  ],
  "12615": [
    { code: "MAS", arr: null, dep: "19:15", day: 1, km: 0 },
    { code: "BZA", arr: "01:50", dep: "02:00", day: 2, km: 430 },
    { code: "WL", arr: "05:30", dep: "05:35", day: 2, km: 640 },
    { code: "NGP", arr: "13:10", dep: "13:20", day: 2, km: 1060 },
    { code: "ET", arr: "19:40", dep: "19:50", day: 2, km: 1350 },
    { code: "BPL", arr: "21:15", dep: "21:25", day: 2, km: 1440 },
    { code: "JHS", arr: "01:30", dep: "01:40", day: 3, km: 1730 },
    { code: "AGC", arr: "04:15", dep: "04:20", day: 3, km: 1945 },
    { code: "NDLS", arr: "07:50", dep: null, day: 3, km: 2140 },
  ],
  "12616": [
    { code: "NDLS", arr: null, dep: "16:10", day: 1, km: 0 },
    { code: "AGC", arr: "19:35", dep: "19:40", day: 1, km: 195 },
    { code: "JHS", arr: "22:40", dep: "22:50", day: 1, km: 410 },
    { code: "BPL", arr: "02:20", dep: "02:30", day: 2, km: 700 },
    { code: "ET", arr: "04:10", dep: "04:20", day: 2, km: 790 },
    { code: "NGP", arr: "10:30", dep: "10:40", day: 2, km: 1080 },
    { code: "WL", arr: "18:00", dep: "18:05", day: 2, km: 1500 },
    { code: "BZA", arr: "21:50", dep: "22:00", day: 2, km: 1710 },
    { code: "MAS", arr: "05:20", dep: null, day: 3, km: 2140 },
  ],
  "12213": [
    { code: "YPR", arr: null, dep: "23:55", day: 1, km: 0 },
    { code: "GTL", arr: "06:40", dep: "06:45", day: 2, km: 280 },
    { code: "NGP", arr: "16:30", dep: "16:40", day: 2, km: 1145 },
    { code: "BPL", arr: "22:45", dep: "22:55", day: 2, km: 1535 },
    { code: "NDLS", arr: "06:30", dep: null, day: 3, km: 2225 },
  ],
  "12214": [
    { code: "NDLS", arr: null, dep: "21:40", day: 1, km: 0 },
    { code: "BPL", arr: "04:25", dep: "04:35", day: 2, km: 690 },
    { code: "NGP", arr: "10:30", dep: "10:40", day: 2, km: 1080 },
    { code: "GTL", arr: "20:15", dep: "20:20", day: 2, km: 1945 },
    { code: "YPR", arr: "03:45", dep: null, day: 3, km: 2225 },
  ],
  "11301": [
    { code: "CSMT", arr: null, dep: "08:10", day: 1, km: 0 },
    { code: "DR", arr: "08:22", dep: "08:25", day: 1, km: 9 },
    { code: "PUNE", arr: "11:45", dep: "11:50", day: 1, km: 190 },
    { code: "DD", arr: "13:25", dep: "13:27", day: 1, km: 265 },
    { code: "SUR", arr: "15:20", dep: "15:30", day: 1, km: 360 },
    { code: "WADI", arr: "18:15", dep: "18:20", day: 1, km: 510 },
    { code: "GTL", arr: "21:30", dep: "21:40", day: 1, km: 680 },
    { code: "DMM", arr: "23:28", dep: "23:30", day: 1, km: 780 },
    { code: "SBC", arr: "03:30", dep: null, day: 2, km: 955 },
  ],
  "11302": [
    { code: "SBC", arr: null, dep: "20:40", day: 1, km: 0 },
    { code: "DMM", arr: "23:58", dep: "00:00", day: 2, km: 175 },
    { code: "GTL", arr: "01:45", dep: "01:55", day: 2, km: 275 },
    { code: "WADI", arr: "05:00", dep: "05:05", day: 2, km: 445 },
    { code: "SUR", arr: "07:40", dep: "07:50", day: 2, km: 595 },
    { code: "DD", arr: "09:35", dep: "09:37", day: 2, km: 690 },
    { code: "PUNE", arr: "11:05", dep: "11:10", day: 2, km: 765 },
    { code: "DR", arr: "14:18", dep: "14:20", day: 2, km: 946 },
    { code: "CSMT", arr: "14:45", dep: null, day: 2, km: 955 },
  ],
  "12629": [
    { code: "YPR", arr: null, dep: "13:55", day: 1, km: 0 },
    { code: "GTL", arr: "21:30", dep: "21:35", day: 1, km: 280 },
    { code: "NGP", arr: "07:40", dep: "07:50", day: 2, km: 1145 },
    { code: "BPL", arr: "13:45", dep: "13:55", day: 2, km: 1535 },
    { code: "AGC", arr: "21:20", dep: "21:25", day: 2, km: 2045 },
    { code: "NZM", arr: "01:10", dep: null, day: 3, km: 2225 },
  ],
  "12630": [
    { code: "NZM", arr: null, dep: "08:15", day: 1, km: 0 },
    { code: "AGC", arr: "11:35", dep: "11:40", day: 1, km: 180 },
    { code: "BPL", arr: "19:00", dep: "19:10", day: 1, km: 690 },
    { code: "NGP", arr: "01:20", dep: "01:30", day: 2, km: 1080 },
    { code: "GTL", arr: "11:10", dep: "11:15", day: 2, km: 1945 },
    { code: "YPR", arr: "18:40", dep: null, day: 2, km: 2225 },
  ],
  "12901": [
    { code: "ADI", arr: null, dep: "22:05", day: 1, km: 0 },
    { code: "BRC", arr: "01:10", dep: "01:20", day: 2, km: 100 },
    { code: "ST", arr: "03:05", dep: "03:10", day: 2, km: 230 },
    { code: "DR", arr: "05:58", dep: "06:00", day: 2, km: 480 },
    { code: "MMCT", arr: "06:30", dep: null, day: 2, km: 490 },
  ],
  "12902": [
    { code: "MMCT", arr: null, dep: "21:55", day: 1, km: 0 },
    { code: "DR", arr: "22:08", dep: "22:10", day: 1, km: 10 },
    { code: "ST", arr: "01:10", dep: "01:15", day: 2, km: 260 },
    { code: "BRC", arr: "03:00", dep: "03:10", day: 2, km: 390 },
    { code: "ADI", arr: "06:15", dep: null, day: 2, km: 490 },
  ],
  "12007": [
    { code: "MAS", arr: null, dep: "06:00", day: 1, km: 0 },
    { code: "KPD", arr: "07:30", dep: "07:32", day: 1, km: 130 },
    { code: "SBC", arr: "11:00", dep: null, day: 1, km: 362 },
  ],
  "12008": [
    { code: "SBC", arr: null, dep: "16:30", day: 1, km: 0 },
    { code: "KPD", arr: "19:40", dep: "19:42", day: 1, km: 232 },
    { code: "MAS", arr: "21:30", dep: null, day: 1, km: 362 },
  ],
};

module.exports = { stations, trains, schedule, FARES };
