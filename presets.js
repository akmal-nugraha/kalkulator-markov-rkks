const MARKOV_PRESETS = {
    2: [
        {
            label: "Uji 1: Pompa Air Laut",
            names: ["Normal", "Degraded"],
            matrix: [
                [0.50, 0.50],
                [0.25, 0.75]
            ],
            p0: [1, 0],
            intervals: 12,
            unit: "minggu",
            tolerance: 0.001
        }
    ],
    3: [
        {
            label: "Uji 3: Generator Diesel",
            names: ["Normal", "Degraded", "Gagal"],
            matrix: [
                [0.80, 0.15, 0.05],
                [0.30, 0.60, 0.10],
                [0.60, 0.10, 0.30]
            ],
            p0: [1, 0, 0],
            intervals: 15,
            unit: "periodik",
            tolerance: 0.001
        },
        {
            label: "Uji 2: Contoh Soal 1",
            names: ["State 1", "State 2", "State 3"],
            matrix: [
                [0.50, 0.40, 0.10],
                [0.20, 0.60, 0.20],
                [0.40, 0.00, 0.60]
            ],
            p0: [1, 0, 0],
            intervals: 15,
            unit: "jam",
            tolerance: 0.001
        }
    ],
    4: [
        {
            label: "Uji 4: Dua Pompa Independen",
            names: ["2 Normal", "P1 Gagal", "P2 Gagal", "2 Gagal"],
            matrix: [
                [0.81, 0.09, 0.09, 0.01],
                [0.45, 0.45, 0.05, 0.05],
                [0.45, 0.05, 0.45, 0.05],
                [0.25, 0.25, 0.25, 0.25]
            ],
            p0: [1, 0, 0, 0],
            intervals: 15,
            unit: "jam",
            tolerance: 0.001
        }
    ]
};