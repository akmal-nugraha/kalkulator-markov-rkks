document.addEventListener("DOMContentLoaded", () => {
    const numStates = parseInt(document.body.getAttribute("data-states"), 10) || 2;
    let tdspChartInstance = null;
    let currentValidData = null;
    let lastCalculationSummary = null;

    // Tandai tab navigasi aktif pada bar putih atas
    document.querySelectorAll(".top-link[data-tab]").forEach(tab => {
        if (parseInt(tab.getAttribute("data-tab"), 10) === numStates) {
            tab.classList.add("active");
        }
    });

    // Elemen DOM utama
    const stateNamesGrid = document.getElementById("stateNamesGrid");
    const matrixInputContainer = document.getElementById("matrixInputContainer");
    const initialProbContainer = document.getElementById("initialProbContainer");
    const initialProbBContainer = document.getElementById("initialProbBContainer");
    const enableCompareP0 = document.getElementById("enableCompareP0");
    const compareP0Wrapper = document.getElementById("compareP0Wrapper");
    const validationBox = document.getElementById("validationBox");

    const inputIntervals = document.getElementById("inputIntervals");
    const inputUnit = document.getElementById("inputUnit");
    const inputTolerance = document.getElementById("inputTolerance");
    const inputPnStep = document.getElementById("inputPnStep");
    const absorbingStateSelect = document.getElementById("absorbingStateSelect");

    // Kontrol ETA (Input Interval & Tombol Start)
    const inputEtaInterval = document.getElementById("inputEtaInterval");
    const btnEtaStart = document.getElementById("btnEtaStart");
    if (inputEtaInterval) {
        inputEtaInterval.value = numStates === 2 ? 3 : 2;
    }

    // Variabel State Simulasi Partikel Markov
    let simState = 0;
    let simStepCount = 0;
    let simVisitCounts = new Array(numStates).fill(0);
    let simRunning = false;
    let simRafId = null;
    let simTimeoutId = null;
    let simSpeed = 1.0;

    // Variabel Animasi Pohon ETA
    let etaAnimating = false;
    let etaAnimRafId = null;
    let etaNextStepTimer = null;

    function getEtaTargetIntervals() {
        if (!inputEtaInterval) return numStates === 2 ? 3 : 2;
        const maxAllowed = numStates === 4 ? 10 : 10;
        let val = parseInt(inputEtaInterval.value, 10);
        if (isNaN(val) || val < 1) val = 1;
        if (val > maxAllowed) {
            val = maxAllowed;
            inputEtaInterval.value = maxAllowed;
        }
        return val;
    }

    // 1. Bangun Form Input Dinamis
    function buildInputForms() {
        const defaultNames = ["Normal", "Degraded", "Gagal", "Rusak Total"];
        const stateOptions = ["Normal", "Degraded", "Gagal", "Standby", "Rusak Total"];

        stateNamesGrid.innerHTML = "";
        for (let i = 0; i < numStates; i++) {
            const div = document.createElement("div");
            div.className = "mini-field";
            const optionsHtml = stateOptions.map(opt =>
                `<option value="${opt}" ${opt === defaultNames[i] ? "selected" : ""}>${opt}</option>`
            ).join("");

            div.innerHTML = `
                <span>State ${i + 1}</span>
                <select id="stateName_${i}">${optionsHtml}</select>
            `;
            stateNamesGrid.appendChild(div);
        }

        let tableHtml = `<table class="matrix-input-table"><thead><tr><th>Dari \\ Ke</th>`;
        for (let j = 0; j < numStates; j++) {
            tableHtml += `<th id="colHead_${j}">S${j + 1}</th>`;
        }
        tableHtml += `<th>Jumlah</th></tr></thead><tbody>`;

        for (let i = 0; i < numStates; i++) {
            tableHtml += `<tr><th id="rowHead_${i}">S${i + 1}</th>`;
            for (let j = 0; j < numStates; j++) {
                const defaultVal = (i === j) ? 1 : 0;
                tableHtml += `
                    <td>
                        <input type="number" step="0.01" min="0" max="1"
                               id="p_${i}_${j}" value="${defaultVal}" class="matrix-cell">
                    </td>`;
            }
            tableHtml += `<td id="rowSum_${i}" class="row-sum-cell sum-ok">1.000</td></tr>`;
        }
        tableHtml += `</tbody></table>`;
        matrixInputContainer.innerHTML = tableHtml;

        initialProbContainer.innerHTML = "";
        for (let i = 0; i < numStates; i++) {
            const div = document.createElement("div");
            div.className = "mini-field";
            div.innerHTML = `
                <span>P<sub>A,${i + 1}</sub>(0)</span>
                <input type="number" step="0.01" min="0" max="1" id="p0_${i}" value="${i === 0 ? 1 : 0}" class="p0-cell">
            `;
            initialProbContainer.appendChild(div);
        }

        initialProbBContainer.innerHTML = "";
        for (let i = 0; i < numStates; i++) {
            const div = document.createElement("div");
            div.className = "mini-field";
            div.innerHTML = `
                <span>P<sub>B,${i + 1}</sub>(0)</span>
                <input type="number" step="0.01" min="0" max="1" id="p0b_${i}" value="${i === 1 ? 1 : 0}" class="p0b-cell">
            `;
            initialProbBContainer.appendChild(div);
        }

        enableCompareP0.addEventListener("change", () => {
            if (enableCompareP0.checked) {
                compareP0Wrapper.classList.remove("hidden");
            } else {
                compareP0Wrapper.classList.add("hidden");
            }
            runFullCalculation();
        });

        document.querySelectorAll(".matrix-cell").forEach(el => {
            el.addEventListener("input", () => {
                updateRowSumsAndPreview();
                drawStateDiagram();
                stopEtaAnimation();
                renderEtaTree(getEtaTargetIntervals(), getEtaTargetIntervals(), false);
            });
        });

        document.querySelectorAll(".p0-cell, .p0b-cell").forEach(el => {
            el.addEventListener("input", () => {
                resetParticleSimulation();
                stopEtaAnimation();
                renderEtaTree(getEtaTargetIntervals(), getEtaTargetIntervals(), false);
            });
        });

        for (let i = 0; i < numStates; i++) {
            document.getElementById(`stateName_${i}`).addEventListener("change", () => {
                syncHeaderNames();
                syncAbsorbingDropdown();
                drawStateDiagram();
                stopEtaAnimation();
                renderEtaTree(getEtaTargetIntervals(), getEtaTargetIntervals(), false);
                runFullCalculation();
            });
        }

        if (absorbingStateSelect) {
            absorbingStateSelect.addEventListener("change", () => {
                const data = readInputs();
                if (currentValidData) {
                    renderAbsorbingAnalysis(data.P, data.names, data.P0, data.unit);
                }
            });
        }

        syncHeaderNames();
        syncAbsorbingDropdown(true);
        updateRowSumsAndPreview();
        drawStateDiagram();
        resetParticleSimulation();
        runFullCalculation();
    }

    function syncHeaderNames() {
        for (let i = 0; i < numStates; i++) {
            const name = document.getElementById(`stateName_${i}`).value.trim() || `State ${i + 1}`;
            const shortName = name.length > 10 ? name.substring(0, 10) + "…" : name;
            document.getElementById(`colHead_${i}`).textContent = shortName;
            document.getElementById(`rowHead_${i}`).textContent = shortName;
        }
    }

    function syncAbsorbingDropdown(setDefaultLast = false) {
        if (!absorbingStateSelect) return;
        const prevVal = absorbingStateSelect.value;
        absorbingStateSelect.innerHTML = "";

        for (let i = 0; i < numStates; i++) {
            const name = document.getElementById(`stateName_${i}`).value.trim() || `State ${i + 1}`;
            const opt = new Option(`State ${i + 1} (${name})`, i);
            absorbingStateSelect.add(opt);
        }

        if (setDefaultLast || prevVal === "") {
            absorbingStateSelect.value = String(numStates - 1);
        } else {
            absorbingStateSelect.value = prevVal;
        }
    }

    function readInputs() {
        const names = [];
        const P = [];
        const P0 = [];
        const P0B = [];

        for (let i = 0; i < numStates; i++) {
            names.push(document.getElementById(`stateName_${i}`).value.trim() || `State ${i + 1}`);
            P0.push(parseFloat(document.getElementById(`p0_${i}`).value));
            P0B.push(parseFloat(document.getElementById(`p0b_${i}`).value));
            const row = [];
            for (let j = 0; j < numStates; j++) {
                row.push(parseFloat(document.getElementById(`p_${i}_${j}`).value));
            }
            P.push(row);
        }

        return {
            names,
            P,
            P0,
            P0B,
            compareEnabled: enableCompareP0.checked,
            N: parseInt(inputIntervals.value, 10),
            unit: inputUnit.value,
            tol: parseFloat(inputTolerance.value)
        };
    }

    function updateRowSumsAndPreview() {
        const { names, P } = readInputs();
        for (let i = 0; i < numStates; i++) {
            const sum = P[i].reduce((acc, v) => acc + (isNaN(v) ? 0 : v), 0);
            const cell = document.getElementById(`rowSum_${i}`);
            cell.textContent = sum.toFixed(3);
            if (Math.abs(sum - 1) <= 1e-6) {
                cell.className = "row-sum-cell sum-ok";
            } else {
                cell.className = "row-sum-cell sum-bad";
            }
        }
        renderMatrixTable("stpmDisplay", P, names);
    }

    function validateInputs(data) {
        const errors = [];
        const eps = 1e-6;

        for (let i = 0; i < numStates; i++) {
            let rowSum = 0;
            for (let j = 0; j < numStates; j++) {
                const val = data.P[i][j];
                if (isNaN(val) || val < 0 || val > 1) {
                    errors.push(`Elemen P[${i + 1},${j + 1}] harus bernilai antara 0 sampai 1.`);
                } else {
                    rowSum += val;
                }
            }
            if (Math.abs(rowSum - 1) > eps) {
                errors.push(`Jumlah baris ke-${i + 1} (${data.names[i]}) adalah ${rowSum.toFixed(4)}, seharusnya tepat 1.`);
            }
        }

        let p0Sum = 0;
        for (let i = 0; i < numStates; i++) {
            const val = data.P0[i];
            if (isNaN(val) || val < 0 || val > 1) {
                errors.push(`Elemen kondisi awal utama P_A,${i + 1}(0) harus antara 0 sampai 1.`);
            } else {
                p0Sum += val;
            }
        }
        if (Math.abs(p0Sum - 1) > eps) {
            errors.push(`Jumlah seluruh elemen kondisi awal utama P_A(0) adalah ${p0Sum.toFixed(4)}, seharusnya tepat 1.`);
        }

        if (data.compareEnabled) {
            let p0bSum = 0;
            for (let i = 0; i < numStates; i++) {
                const val = data.P0B[i];
                if (isNaN(val) || val < 0 || val > 1) {
                    errors.push(`Elemen kondisi awal kedua P_B,${i + 1}(0) harus antara 0 sampai 1.`);
                } else {
                    p0bSum += val;
                }
            }
            if (Math.abs(p0bSum - 1) > eps) {
                errors.push(`Jumlah seluruh elemen kondisi awal kedua P_B(0) adalah ${p0bSum.toFixed(4)}, seharusnya tepat 1.`);
            }
        }

        if (isNaN(data.N) || data.N < 1 || data.N > 500) {
            errors.push("Jumlah interval N harus bilangan bulat antara 1 sampai 500.");
        }
        if (isNaN(data.tol) || data.tol <= 0) {
            errors.push("Toleransi steady state harus lebih besar dari 0 (misal 0.001).");
        }

        return errors;
    }

    // =========================================================================
    // OUTPUT 1: STATE DIAGRAM + SIMULASI TRANSISI (PLAY, PAUSE, & SPEED SLIDER)
    // =========================================================================
    function getDiagramNodes() {
        const r = 30;
        const layouts = {
            2: [
                { x: 145, y: 200, loopAngle: Math.PI, labelDx: 0, labelDy: r + 18 },
                { x: 375, y: 200, loopAngle: 0, labelDx: 0, labelDy: r + 18 }
            ],
            3: [
                { x: 260, y: 90, loopAngle: -Math.PI / 2, labelDx: 0, labelDy: r + 18 },
                { x: 135, y: 300, loopAngle: (3 * Math.PI) / 4, labelDx: 0, labelDy: r + 18 },
                { x: 385, y: 300, loopAngle: Math.PI / 4, labelDx: 0, labelDy: r + 18 }
            ],
            4: [
                { x: 150, y: 90, loopAngle: (-3 * Math.PI) / 4, labelDx: -62, labelDy: 4 },
                { x: 370, y: 90, loopAngle: -Math.PI / 4, labelDx: 62, labelDy: 4 },
                { x: 370, y: 290, loopAngle: Math.PI / 4, labelDx: 62, labelDy: 4 },
                { x: 150, y: 290, loopAngle: (3 * Math.PI) / 4, labelDx: -62, labelDy: 4 }
            ]
        };
        return { nodes: layouts[numStates], r };
    }

    function drawStateDiagram() {
        const svg = document.getElementById("stateDiagramSvg");
        const { names, P } = readInputs();
        const { nodes, r } = getDiagramNodes();

        let content = `
            <defs>
                <marker id="arrowhead" viewBox="0 0 10 10" refX="9" refY="5"
                    markerWidth="6" markerHeight="6" orient="auto">
                    <path d="M 0 1 L 10 5 L 0 9 z" fill="#005894" />
                </marker>
            </defs>
        `;

        for (let i = 0; i < numStates; i++) {
            for (let j = 0; j < numStates; j++) {
                const prob = P[i][j];
                if (isNaN(prob) || prob <= 0) continue;

                const label = prob.toFixed(2).replace(/\.?0+$/, "") || "0";
                const pathId = `edge_${i}_${j}`;

                if (i === j) {
                    const ang = nodes[i].loopAngle;
                    const a1 = ang - 0.45;
                    const a2 = ang + 0.45;
                    const sx = nodes[i].x + r * Math.cos(a1);
                    const sy = nodes[i].y + r * Math.sin(a1);
                    const ex = nodes[i].x + r * Math.cos(a2);
                    const ey = nodes[i].y + r * Math.sin(a2);

                    const cx1 = nodes[i].x + (r + 54) * Math.cos(a1 - 0.25);
                    const cy1 = nodes[i].y + (r + 54) * Math.sin(a1 - 0.25);
                    const cx2 = nodes[i].x + (r + 54) * Math.cos(a2 + 0.25);
                    const cy2 = nodes[i].y + (r + 54) * Math.sin(a2 + 0.25);

                    const tx = nodes[i].x + (r + 50) * Math.cos(ang);
                    const ty = nodes[i].y + (r + 50) * Math.sin(ang);

                    content += `
                        <path id="${pathId}" d="M ${sx.toFixed(1)} ${sy.toFixed(1)} C ${cx1.toFixed(1)} ${cy1.toFixed(1)}, ${cx2.toFixed(1)} ${cy2.toFixed(1)}, ${ex.toFixed(1)} ${ey.toFixed(1)}"
                              fill="none" stroke="#005894" stroke-width="2" marker-end="url(#arrowhead)" />
                        <rect x="${tx - 17}" y="${ty - 9}" width="34" height="17" rx="4" fill="#ffffff" stroke="#bae6fd" />
                        <text x="${tx}" y="${ty + 3}" text-anchor="middle" font-size="10.5" font-weight="bold" fill="#0f172a">${label}</text>
                    `;
                } else {
                    const p1 = nodes[i];
                    const p2 = nodes[j];
                    const dx = p2.x - p1.x;
                    const dy = p2.y - p1.y;
                    const dist = Math.hypot(dx, dy);
                    const ux = dx / dist;
                    const uy = dy / dist;

                    const nx = -uy;
                    const ny = ux;
                    const curveOffset = 24;

                    const midX = (p1.x + p2.x) / 2 + nx * curveOffset;
                    const midY = (p1.y + p2.y) / 2 + ny * curveOffset;

                    const aStart = Math.atan2(midY - p1.y, midX - p1.x);
                    const aEnd = Math.atan2(midY - p2.y, midX - p2.x);
                    const sx = p1.x + r * Math.cos(aStart);
                    const sy = p1.y + r * Math.sin(aStart);
                    const ex = p2.x + r * Math.cos(aEnd);
                    const ey = p2.y + r * Math.sin(aEnd);

                    const t = 0.30;
                    const omt = 1 - t;
                    const lx = omt * omt * sx + 2 * omt * t * midX + t * t * ex;
                    const ly = omt * omt * sy + 2 * omt * t * midY + t * t * ey;

                    content += `
                        <path id="${pathId}" d="M ${sx.toFixed(1)} ${sy.toFixed(1)} Q ${midX.toFixed(1)} ${midY.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}"
                              fill="none" stroke="#005894" stroke-width="2" marker-end="url(#arrowhead)" />
                        <rect x="${lx - 17}" y="${ly - 9}" width="34" height="17" rx="4" fill="#ffffff" stroke="#cbd5e1" />
                        <text x="${lx}" y="${ly + 3.5}" text-anchor="middle" font-size="10.5" font-weight="bold" fill="#004b7c">${label}</text>
                    `;
                }
            }
        }

        nodes.forEach((node, idx) => {
            const isActive = idx === simState;
            const labelName = names[idx].length > 12 ? names[idx].substring(0, 12) + "…" : names[idx];
            content += `
                <circle id="nodeCircle_${idx}" cx="${node.x}" cy="${node.y}" r="${r}"
                        fill="${isActive ? "#0284c7" : "#005894"}"
                        stroke="${isActive ? "#f59e0b" : "#ffffff"}"
                        stroke-width="${isActive ? "4.5" : "3"}" />
                <text x="${node.x}" y="${node.y + 6}" text-anchor="middle" fill="#ffffff" font-size="17" font-weight="bold">${idx + 1}</text>
                <text x="${node.x + node.labelDx}" y="${node.y + node.labelDy}" text-anchor="middle" fill="#1e293b" font-size="11.5" font-weight="bold">${labelName}</text>
            `;
        });

        const curNode = nodes[simState] || nodes[0];
        content += `
            <circle id="markovParticle" cx="${curNode.x}" cy="${curNode.y - 14}" r="8"
                    fill="#f59e0b" stroke="#ffffff" stroke-width="2.5" />
        `;

        svg.innerHTML = content;
    }

    function sampleInitialState(P0) {
        const r = Math.random();
        let cum = 0;
        for (let i = 0; i < P0.length; i++) {
            cum += isNaN(P0[i]) ? 0 : P0[i];
            if (r <= cum) return i;
        }
        return 0;
    }

    function sampleNextState(rowProbs) {
        const r = Math.random();
        let cum = 0;
        for (let j = 0; j < rowProbs.length; j++) {
            cum += isNaN(rowProbs[j]) ? 0 : rowProbs[j];
            if (r <= cum) return j;
        }
        return rowProbs.length - 1;
    }

    function updateSimStatusBar() {
        const bar = document.getElementById("simStatusBar");
        if (!bar) return;
        const { names } = readInputs();
        const total = Math.max(1, simStepCount + 1);
        const freqs = simVisitCounts.map((cnt, idx) =>
            `${names[idx]}: <strong>${((cnt / total) * 100).toFixed(1)}%</strong>`
        ).join(" &bull; ");

        bar.innerHTML = `
            <strong>Interval Simulasi: n = ${simStepCount}</strong> &mdash; Posisi Saat Ini: <strong>State ${simState + 1} (${names[simState]})</strong><br>
            Proporsi Kunjungan Empiris: ${freqs}
        `;
    }

    function animateParticleTransition(onComplete) {
        if (!simRunning) return;

        const data = readInputs();
        const row = data.P[simState];
        const rowSum = row.reduce((a, b) => a + (isNaN(b) ? 0 : b), 0);
        if (Math.abs(rowSum - 1) > 1e-4) {
            pauseSimulation();
            return;
        }

        const nextState = sampleNextState(row);
        const pathEl = document.getElementById(`edge_${simState}_${nextState}`);
        const particle = document.getElementById("markovParticle");
        const { nodes } = getDiagramNodes();

        if (!pathEl || !particle) {
            simState = nextState;
            simStepCount++;
            simVisitCounts[simState]++;
            drawStateDiagram();
            updateSimStatusBar();
            if (onComplete) onComplete();
            return;
        }

        const totalLen = pathEl.getTotalLength();
        const baseDuration = 600;
        const duration = Math.max(120, baseDuration / simSpeed);
        const startTime = performance.now();

        pathEl.setAttribute("stroke", "#f59e0b");
        pathEl.setAttribute("stroke-width", "3.5");

        function frame(now) {
            if (!simRunning) return;
            const elapsed = now - startTime;
            const progress = Math.min(1, elapsed / duration);
            const pt = pathEl.getPointAtLength(progress * totalLen);
            particle.setAttribute("cx", pt.x.toFixed(1));
            particle.setAttribute("cy", pt.y.toFixed(1));

            if (progress < 1) {
                simRafId = requestAnimationFrame(frame);
            } else {
                simState = nextState;
                simStepCount++;
                simVisitCounts[simState]++;
                drawStateDiagram();
                const destNode = nodes[simState];
                const newParticle = document.getElementById("markovParticle");
                if (newParticle && destNode) {
                    newParticle.setAttribute("cx", destNode.x);
                    newParticle.setAttribute("cy", destNode.y - 14);
                }
                updateSimStatusBar();
                if (onComplete) onComplete();
            }
        }

        simRafId = requestAnimationFrame(frame);
    }

    function startSimLoop() {
        if (!simRunning) return;
        animateParticleTransition(() => {
            if (simRunning) {
                const pauseDelay = Math.max(60, 300 / simSpeed);
                simTimeoutId = setTimeout(startSimLoop, pauseDelay);
            }
        });
    }

    function playSimulation() {
        if (simRunning) return;
        simRunning = true;
        document.getElementById("btnSimPlay").disabled = true;
        document.getElementById("btnSimPause").disabled = false;
        startSimLoop();
    }

    function pauseSimulation() {
        simRunning = false;
        if (simRafId) cancelAnimationFrame(simRafId);
        if (simTimeoutId) clearTimeout(simTimeoutId);
        document.getElementById("btnSimPlay").disabled = false;
        document.getElementById("btnSimPause").disabled = true;
    }

    function resetParticleSimulation() {
        pauseSimulation();
        const { P0 } = readInputs();
        simState = sampleInitialState(P0);
        simStepCount = 0;
        simVisitCounts = new Array(numStates).fill(0);
        simVisitCounts[simState] = 1;
        drawStateDiagram();
        updateSimStatusBar();
    }

    document.getElementById("btnSimPlay").addEventListener("click", playSimulation);
    document.getElementById("btnSimPause").addEventListener("click", pauseSimulation);

    const speedRange = document.getElementById("simSpeedRange");
    const speedLabel = document.getElementById("simSpeedLabel");
    if (speedRange && speedLabel) {
        speedRange.addEventListener("input", (e) => {
            simSpeed = parseFloat(e.target.value) || 1.0;
            speedLabel.textContent = `${simSpeed.toFixed(2).replace(/\.00$/, ".0")}x`;
        });
    }

    // =========================================================================
    // POHON KEJADIAN (EVENT TREE ANALYSIS / ETA)
    // Input: Interval (angka) & Tombol Start (animasi kiri ke kanan -> state)
    // =========================================================================
    function stopEtaAnimation() {
        etaAnimating = false;
        if (etaAnimRafId) cancelAnimationFrame(etaAnimRafId);
        if (etaNextStepTimer) clearTimeout(etaNextStepTimer);
        if (btnEtaStart) {
            btnEtaStart.disabled = false;
            btnEtaStart.textContent = "Start";
        }
    }

    function renderEtaTree(targetLevel, totalLevels, animateThisLevel = false, onLevelComplete = null) {
        const svg = document.getElementById("etaTreeSvg");
        const desc = document.getElementById("etaDescription");
        if (!svg) return;

        const { names, P, P0 } = readInputs();
        if (targetLevel > totalLevels) targetLevel = totalLevels;

        const totalLeafPaths = Math.pow(numStates, totalLevels);
        desc.innerHTML = `Menampilkan percabangan kejadian untuk sistem <strong>${numStates} State</strong> hingga <strong>${totalLevels} interval</strong> (${totalLeafPaths} lintasan akhir).`;

        let rootIdx = 0;
        let maxP0 = -1;
        P0.forEach((v, idx) => {
            if (!isNaN(v) && v > maxP0) {
                maxP0 = v;
                rootIdx = idx;
            }
        });

        const width = Math.max(1180, 260 + totalLevels * 230);
        const height = Math.max(520, totalLeafPaths * 28 + 70);
        svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
        svg.style.minWidth = `${width}px`;
        svg.style.height = `${height}px`;

        const marginX = 90;
        const levelGap = (width - 2 * marginX - 180) / Math.max(1, totalLevels);

        const levels = [[{ state: rootIdx, prob: 1, parentIdx: null, transProb: 1 }]];
        for (let lv = 1; lv <= totalLevels; lv++) {
            const prevNodes = levels[lv - 1];
            const curNodes = [];
            prevNodes.forEach((pNode, pIdx) => {
                for (let s = 0; s < numStates; s++) {
                    const tp = isNaN(P[pNode.state][s]) ? 0 : P[pNode.state][s];
                    curNodes.push({
                        state: s,
                        prob: pNode.prob * tp,
                        transProb: tp,
                        parentIdx: pIdx
                    });
                }
            });
            levels.push(curNodes);
        }

        levels.forEach((nodesAtLv, lv) => {
            const count = nodesAtLv.length;
            const stepY = (height - 60) / count;
            nodesAtLv.forEach((nd, idx) => {
                nd.x = marginX + lv * levelGap;
                nd.y = 40 + stepY * (idx + 0.5);
            });
        });

        const palette = ["#005894", "#d97706", "#dc2626", "#059669"];
        let out = "";

        for (let lv = 0; lv <= targetLevel; lv++) {
            const hx = marginX + lv * levelGap;
            out += `<text x="${hx}" y="20" text-anchor="middle" font-size="12" font-weight="bold" fill="#334155">Interval n=${lv}</text>`;
        }

        for (let lv = 1; lv <= targetLevel; lv++) {
            const prevNodes = levels[lv - 1];
            const curNodes = levels[lv];
            const isAnimatedLv = animateThisLevel && lv === targetLevel;

            curNodes.forEach(nd => {
                const parent = prevNodes[nd.parentIdx];
                const len = Math.hypot(nd.x - parent.x, nd.y - parent.y);
                const strokeColor = isAnimatedLv ? "#f59e0b" : "#94a3b8";
                const strokeW = isAnimatedLv ? 2.4 : 1.4;

                const dashAttr = isAnimatedLv
                    ? `class="eta-anim-line" data-len="${len.toFixed(1)}" stroke-dasharray="${len.toFixed(1)}" stroke-dashoffset="${len.toFixed(1)}"`
                    : ``;

                out += `<line x1="${parent.x}" y1="${parent.y}" x2="${nd.x}" y2="${nd.y}"
                              stroke="${strokeColor}" stroke-width="${strokeW}" ${dashAttr} />`;

                if (curNodes.length <= 32) {
                    const mx = (parent.x + nd.x) / 2;
                    const my = (parent.y + nd.y) / 2 - 4;
                    const labelVis = isAnimatedLv ? `class="eta-anim-edge-label" opacity="0"` : ``;
                    out += `<text x="${mx}" y="${my}" text-anchor="middle" font-size="9.5" font-weight="bold" fill="#475569" ${labelVis}>${nd.transProb.toFixed(2)}</text>`;
                }
            });
        }

        for (let lv = 0; lv <= targetLevel; lv++) {
            const curNodes = levels[lv];
            const nodeR = curNodes.length > 16 ? 7 : 11;
            const isAnimatedLv = animateThisLevel && lv === targetLevel && lv > 0;
            const nodeGroupAttr = isAnimatedLv ? `class="eta-anim-node" opacity="0"` : ``;

            curNodes.forEach(nd => {
                const col = palette[nd.state % palette.length];
                out += `<g ${nodeGroupAttr}>`;
                out += `<circle cx="${nd.x}" cy="${nd.y}" r="${nodeR}" fill="${col}" stroke="#ffffff" stroke-width="1.5" />`;

                if (curNodes.length <= 16) {
                    out += `<text x="${nd.x}" y="${nd.y + 3.5}" text-anchor="middle" fill="#ffffff" font-size="10" font-weight="bold">S${nd.state + 1}</text>`;
                }

                if (lv === targetLevel) {
                    const labelText = `S${nd.state + 1} (${names[nd.state]}): P = ${nd.prob.toFixed(4)}`;
                    out += `<text x="${nd.x + nodeR + 8}" y="${nd.y + 3.5}" text-anchor="start" fill="#0f172a" font-size="10.5" font-weight="bold">${labelText}</text>`;
                }
                out += `</g>`;
            });
        }

        svg.innerHTML = out;

        if (animateThisLevel && targetLevel > 0) {
            const animLines = svg.querySelectorAll(".eta-anim-line");
            const animEdgeLabels = svg.querySelectorAll(".eta-anim-edge-label");
            const animNodes = svg.querySelectorAll(".eta-anim-node");

            const lineDuration = 550;
            const nodeDuration = 280;
            const startTime = performance.now();

            function stepAnim(now) {
                const elapsed = now - startTime;

                if (elapsed < lineDuration) {
                    const p = elapsed / lineDuration;
                    animLines.forEach(line => {
                        const totalLen = parseFloat(line.getAttribute("data-len"));
                        line.setAttribute("stroke-dashoffset", (totalLen * (1 - p)).toFixed(1));
                    });
                    if (p > 0.45) {
                        const labelOp = Math.min(1, (p - 0.45) / 0.4);
                        animEdgeLabels.forEach(lbl => lbl.setAttribute("opacity", labelOp.toFixed(2)));
                    }
                    etaAnimRafId = requestAnimationFrame(stepAnim);
                } else if (elapsed < lineDuration + nodeDuration) {
                    animLines.forEach(line => line.setAttribute("stroke-dashoffset", "0"));
                    animEdgeLabels.forEach(lbl => lbl.setAttribute("opacity", "1"));
                    const nodeOp = Math.min(1, (elapsed - lineDuration) / nodeDuration);
                    animNodes.forEach(g => g.setAttribute("opacity", nodeOp.toFixed(2)));
                    etaAnimRafId = requestAnimationFrame(stepAnim);
                } else {
                    animLines.forEach(line => {
                        line.setAttribute("stroke-dashoffset", "0");
                        line.setAttribute("stroke", "#005894");
                    });
                    animEdgeLabels.forEach(lbl => lbl.setAttribute("opacity", "1"));
                    animNodes.forEach(g => g.setAttribute("opacity", "1"));
                    if (onLevelComplete) onLevelComplete();
                }
            }

            etaAnimRafId = requestAnimationFrame(stepAnim);
        } else if (onLevelComplete) {
            onLevelComplete();
        }
    }

    if (inputEtaInterval) {
        inputEtaInterval.addEventListener("input", () => {
            stopEtaAnimation();
            const target = getEtaTargetIntervals();
            renderEtaTree(target, target, false);
        });
    }

    if (btnEtaStart) {
        btnEtaStart.addEventListener("click", () => {
            stopEtaAnimation();
            const totalLevels = getEtaTargetIntervals();

            etaAnimating = true;
            btnEtaStart.disabled = true;
            btnEtaStart.textContent = "Berjalan...";
            let currentLv = 0;

            function playNextLevel() {
                if (!etaAnimating) return;
                renderEtaTree(currentLv, totalLevels, currentLv > 0, () => {
                    if (!etaAnimating) return;
                    if (currentLv < totalLevels) {
                        currentLv++;
                        etaNextStepTimer = setTimeout(playNextLevel, currentLv === 1 ? 350 : 250);
                    } else {
                        stopEtaAnimation();
                    }
                });
            }

            playNextLevel();
        });
    }

    // =========================================================================
    // FUNGSI ALJABAR MATRIKS & INVERS
    // =========================================================================
    function multiplyVecMat(vec, mat) {
        const res = new Array(vec.length).fill(0);
        for (let j = 0; j < mat.length; j++) {
            for (let i = 0; i < vec.length; i++) {
                res[j] += vec[i] * mat[i][j];
            }
        }
        return res;
    }

    function multiplyMatMat(A, B) {
        const n = A.length;
        const C = Array.from({ length: n }, () => new Array(n).fill(0));
        for (let i = 0; i < n; i++) {
            for (let k = 0; k < n; k++) {
                for (let j = 0; j < n; j++) {
                    C[i][j] += A[i][k] * B[k][j];
                }
            }
        }
        return C;
    }

    function matrixPower(P, power) {
        const n = P.length;
        let res = Array.from({ length: n }, (_, i) =>
            Array.from({ length: n }, (__, j) => (i === j ? 1 : 0))
        );
        let base = P.map(r => [...r]);
        let exp = power;
        while (exp > 0) {
            if (exp % 2 === 1) res = multiplyMatMat(res, base);
            base = multiplyMatMat(base, base);
            exp = Math.floor(exp / 2);
        }
        return res;
    }

    function solveLinearSystem(A, b) {
        const n = b.length;
        const M = A.map((row, i) => [...row, b[i]]);

        for (let col = 0; col < n; col++) {
            let maxRow = col;
            for (let row = col + 1; row < n; row++) {
                if (Math.abs(M[row][col]) > Math.abs(M[maxRow][col])) {
                    maxRow = row;
                }
            }
            [M[col], M[maxRow]] = [M[maxRow], M[col]];

            if (Math.abs(M[col][col]) < 1e-12) return null;

            for (let row = col + 1; row < n; row++) {
                const factor = M[row][col] / M[col][col];
                for (let k = col; k <= n; k++) {
                    M[row][k] -= factor * M[col][k];
                }
            }
        }

        const x = new Array(n).fill(0);
        for (let i = n - 1; i >= 0; i--) {
            let sum = M[i][n];
            for (let j = i + 1; j < n; j++) {
                sum -= M[i][j] * x[j];
            }
            x[i] = sum / M[i][i];
        }
        return x;
    }

    function invertMatrix(M) {
        const n = M.length;
        const aug = M.map((row, i) => [
            ...row,
            ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))
        ]);

        for (let col = 0; col < n; col++) {
            let maxRow = col;
            for (let row = col + 1; row < n; row++) {
                if (Math.abs(aug[row][col]) > Math.abs(aug[maxRow][col])) {
                    maxRow = row;
                }
            }
            [aug[col], aug[maxRow]] = [aug[maxRow], aug[col]];

            const pivot = aug[col][col];
            if (Math.abs(pivot) < 1e-12) return null;

            for (let k = 0; k < 2 * n; k++) {
                aug[col][k] /= pivot;
            }

            for (let row = 0; row < n; row++) {
                if (row === col) continue;
                const factor = aug[row][col];
                for (let k = 0; k < 2 * n; k++) {
                    aug[row][k] -= factor * aug[col][k];
                }
            }
        }

        return aug.map(row => row.slice(n));
    }

    function renderMatrixTable(containerId, mat, rowLabels, colLabels = rowLabels) {
        const container = document.getElementById(containerId);
        if (!container) return;
        let html = `<table class="clean-matrix-table"><thead><tr><th>State</th>`;
        colLabels.forEach(lbl => {
            html += `<th>${lbl}</th>`;
        });
        html += `</tr></thead><tbody>`;
        mat.forEach((row, i) => {
            html += `<tr><th>${rowLabels[i]}</th>`;
            row.forEach(val => {
                html += `<td>${isNaN(val) ? "-" : val.toFixed(4)}</td>`;
            });
            html += `</tr>`;
        });
        html += `</tbody></table>`;
        container.innerHTML = html;
    }

    // =========================================================================
    // HITUNG SELURUH OUTPUT
    // =========================================================================
    function computeTdspHistory(P, P0, maxScan, tol) {
        const history = [];
        let curr = [...P0];
        let steadyN = null;

        history.push({ n: 0, probs: [...curr], maxDiff: null });

        for (let n = 1; n <= maxScan; n++) {
            const next = multiplyVecMat(curr, P);
            let maxDiff = 0;
            for (let j = 0; j < numStates; j++) {
                const diff = Math.abs(next[j] - curr[j]);
                if (diff > maxDiff) maxDiff = diff;
            }
            if (steadyN === null && maxDiff < tol) {
                steadyN = n;
            }
            history.push({ n, probs: [...next], maxDiff });
            curr = next;
        }
        return { history, steadyN };
    }

    function runFullCalculation() {
        const data = readInputs();
        const errors = validateInputs(data);

        if (errors.length > 0) {
            validationBox.innerHTML = `<strong>Validasi Input Gagal:</strong><ul>${errors.map(e => `<li>${e}</li>`).join("")}</ul>`;
            validationBox.classList.remove("hidden");
            return;
        }
        validationBox.classList.add("hidden");
        currentValidData = data;

        const maxScan = Math.max(data.N, 100);
        const resA = computeTdspHistory(data.P, data.P0, maxScan, data.tol);
        const displayRowsA = resA.history.slice(0, data.N + 1);

        let displayRowsB = null;
        if (data.compareEnabled) {
            const resB = computeTdspHistory(data.P, data.P0B, maxScan, data.tol);
            displayRowsB = resB.history.slice(0, data.N + 1);
        }

        // 2. Render Tabel TDSP
        const thead = document.querySelector("#tdspTable thead");
        const tbody = document.querySelector("#tdspTable tbody");
        thead.innerHTML = `<tr>
            <th>Interval (n)</th>
            ${data.names.map((nm, i) => `<th>P<sub>${i + 1}</sub> (${nm})</th>`).join("")}
            <th>Max &Delta;P</th>
        </tr>`;

        tbody.innerHTML = displayRowsA.map(row => {
            const isSteady = resA.steadyN !== null && row.n === resA.steadyN;
            return `<tr class="${isSteady ? "steady-row" : ""}">
                <td>${row.n}</td>
                ${row.probs.map(v => `<td>${v.toFixed(4)}</td>`).join("")}
                <td>${row.maxDiff === null ? "&mdash;" : row.maxDiff.toFixed(4)}</td>
            </tr>`;
        }).join("");

        // 3. Render Grafik TDSP
        renderTdspChart(displayRowsA, displayRowsB, data.names, data.unit, resA.steadyN);

        // 4. Render Limiting Values
        const alphas = renderLimitingValues(data.P, data.names);

        // 5. Render Interval Steady State
        const steadyBox = document.getElementById("steadyStateBox");
        if (resA.steadyN !== null) {
            steadyBox.innerHTML = `
                <strong>Interval Steady State Tercapai pada: n = ${resA.steadyN} (${resA.steadyN} ${data.unit})</strong><br>
                Artinya: Setelah beroperasi selama <strong>${resA.steadyN} ${data.unit}</strong>, perubahan maksimum peluang antar-state sudah kurang dari toleransi (${data.tol}), sehingga sistem berada dalam kondisi tunak (<em>steady state</em>).
            `;
        } else {
            steadyBox.innerHTML = `
                <strong>Steady state belum tercapai hingga n = ${maxScan} ${data.unit}.</strong><br>
                Perbesar jumlah interval N atau periksa apakah rantai Markov bersifat periodik/absorbing.
            `;
        }

        // 6. Render Matriks P^n
        document.getElementById("pnUnitLabel").textContent = data.unit;
        updatePnMatrix(data.names);

        // Analisis Absorbing State
        renderAbsorbingAnalysis(data.P, data.names, data.P0, data.unit);

        // Pohon ETA
        stopEtaAnimation();
        const targetEta = getEtaTargetIntervals();
        renderEtaTree(targetEta, targetEta, false);

        // Simpan ringkasan untuk Ekspor CSV
        lastCalculationSummary = {
            data,
            rows: displayRowsA,
            steadyN: resA.steadyN,
            alphas
        };
    }

    function renderTdspChart(rowsA, rowsB, names, unit, steadyN) {
        const ctx = document.getElementById("tdspChart").getContext("2d");
        const palette = ["#005894", "#d97706", "#dc2626", "#059669"];
        const labels = rowsA.map(r => r.n);

        const datasets = names.map((nm, idx) => ({
            label: rowsB ? `PA: P${idx + 1} (${nm})` : `P${idx + 1} (${nm})`,
            data: rowsA.map(r => Number(r.probs[idx].toFixed(4))),
            borderColor: palette[idx % palette.length],
            backgroundColor: palette[idx % palette.length],
            borderWidth: 2.5,
            tension: 0.2,
            pointRadius: 3
        }));

        if (rowsB) {
            names.forEach((nm, idx) => {
                datasets.push({
                    label: `PB: P${idx + 1} (${nm})`,
                    data: rowsB.map(r => Number(r.probs[idx].toFixed(4))),
                    borderColor: palette[idx % palette.length],
                    backgroundColor: "transparent",
                    borderWidth: 2,
                    borderDash: [6, 4],
                    tension: 0.2,
                    pointRadius: 2
                });
            });
        }

        const steadyLinePlugin = {
            id: "steadyLine",
            afterDatasetsDraw(chart) {
                if (steadyN === null || steadyN > rowsA[rowsA.length - 1].n) return;
                const { ctx, chartArea: { top, bottom }, scales: { x } } = chart;
                const xPos = x.getPixelForValue(steadyN);

                ctx.save();
                ctx.beginPath();
                ctx.setLineDash([6, 5]);
                ctx.lineWidth = 2;
                ctx.strokeStyle = "#dc2626";
                ctx.moveTo(xPos, top);
                ctx.lineTo(xPos, bottom);
                ctx.stroke();

                ctx.fillStyle = "#dc2626";
                ctx.font = "bold 11px Segoe UI";
                ctx.fillText(`Steady (n=${steadyN})`, xPos + 6, top + 14);
                ctx.restore();
            }
        };

        const compareNote = rowsB ? " (Garis solid = P<sub>A</sub>(0), garis putus-putus = P<sub>B</sub>(0))" : "";
        document.getElementById("chartLegendNote").innerHTML = steadyN !== null
            ? `Daerah di kiri garis merah (n &lt; ${steadyN}) adalah <strong>daerah transien</strong>; di kanan (n &ge; ${steadyN}) adalah <strong>daerah steady state</strong>.${compareNote}`
            : `Grafik peluang tiap state terhadap interval (${unit}).${compareNote}`;

        if (tdspChartInstance) {
            tdspChartInstance.destroy();
        }

        tdspChartInstance = new Chart(ctx, {
            type: "line",
            data: { labels, datasets },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                scales: {
                    x: { title: { display: true, text: `Interval (n) [${unit}]` } },
                    y: { min: 0, max: 1, title: { display: true, text: "Peluang State" } }
                }
            },
            plugins: [steadyLinePlugin]
        });
    }

    function renderLimitingValues(P, names) {
        const n = numStates;
        const eqLines = [];
        const A = [];
        const b = [];
        const formattedLabels = names.map((nm, i) => `${i + 1} (${nm})`);

        for (let j = 0; j < n - 1; j++) {
            const rowA = [];
            const terms = [];
            for (let i = 0; i < n; i++) {
                const coeff = P[i][j] - (i === j ? 1 : 0);
                rowA.push(coeff);
                terms.push(`${coeff >= 0 && i > 0 ? "+ " : ""}${coeff.toFixed(2)}·α${i + 1}`);
            }
            A.push(rowA);
            b.push(0);
            eqLines.push(`${terms.join(" ")} = 0`);
        }

        A.push(new Array(n).fill(1));
        b.push(1);
        eqLines.push(`${names.map((_, i) => `α${i + 1}`).join(" + ")} = 1`);

        document.getElementById("alphaEquations").innerHTML = eqLines.join("<br>");
        renderMatrixTable("matrixADisplay", A, formattedLabels);

        const alphas = solveLinearSystem(A, b);
        const resultContainer = document.getElementById("limitingValuesResult");
        if (alphas) {
            resultContainer.innerHTML = alphas.map((val, idx) => `
                <div class="lim-card">
                    <div class="lim-name">P<sub>${idx + 1}</sub> (${names[idx]})</div>
                    <div class="lim-val">${val.toFixed(4)}</div>
                </div>
            `).join("");
        } else {
            resultContainer.innerHTML = `<p>Sistem persamaan singular (tidak memiliki solusi tunggal).</p>`;
        }
        return alphas;
    }

    function updatePnMatrix(names) {
        if (!currentValidData) return;
        const nStep = Math.max(1, parseInt(inputPnStep.value, 10) || 1);
        const Pn = matrixPower(currentValidData.P, nStep);
        const formattedLabels = names.map((nm, i) => `${i + 1} (${nm})`);
        renderMatrixTable("matrixPnDisplay", Pn, formattedLabels);
    }

    function renderAbsorbingAnalysis(P, names, P0, unit) {
        if (!absorbingStateSelect) return;
        const absIdx = parseInt(absorbingStateSelect.value, 10);

        const transientIndices = [];
        for (let i = 0; i < numStates; i++) {
            if (i !== absIdx) transientIndices.push(i);
        }

        const transientLabels = transientIndices.map(idx => `S${idx + 1} (${names[idx]})`);
        const Q = transientIndices.map(rIdx =>
            transientIndices.map(cIdx => P[rIdx][cIdx])
        );

        renderMatrixTable("matrixQDisplay", Q, transientLabels);

        const m = Q.length;
        const IminusQ = Array.from({ length: m }, (_, i) =>
            Array.from({ length: m }, (__, j) => (i === j ? 1 : 0) - Q[i][j])
        );

        const N = invertMatrix(IminusQ);
        const resultBox = document.getElementById("absorbingResultBox");
        const stepsContainer = document.getElementById("absorbingStepsTable");

        if (!N) {
            document.getElementById("matrixNDisplay").innerHTML = `<p>Matriks (I &minus; Q) singular (tidak dapat diinvers karena tidak ada jalur menuju state absorbing).</p>`;
            resultBox.innerHTML = `<strong>Perhitungan tidak dapat dilanjutkan:</strong> Sistem tidak pernah mencapai State ${absIdx + 1} (${names[absIdx]}).`;
            stepsContainer.innerHTML = "";
            return;
        }

        renderMatrixTable("matrixNDisplay", N, transientLabels);

        const expectedSteps = N.map(row => row.reduce((sum, val) => sum + val, 0));

        let weightedSteps = 0;
        let transientP0Sum = 0;
        transientIndices.forEach((origIdx, tIdx) => {
            weightedSteps += P0[origIdx] * expectedSteps[tIdx];
            transientP0Sum += P0[origIdx];
        });

        const targetAbsName = `State ${absIdx + 1} (${names[absIdx]})`;
        if (transientP0Sum > 0) {
            resultBox.innerHTML = `
                <strong>Rata-rata interval sebelum masuk ke ${targetAbsName} (berdasarkan kondisi awal P(0)):</strong><br>
                <span style="font-size: 1.35rem; font-weight: 800; color: #004b7c;">${weightedSteps.toFixed(2)} ${unit}</span>
            `;
        } else {
            resultBox.innerHTML = `
                <strong>Kondisi awal P(0) sudah berada 100% di ${targetAbsName} (0 ${unit}).</strong>
            `;
        }

        let tableHtml = `<table class="clean-matrix-table">
            <thead>
                <tr>
                    <th>State Awal</th>
                    <th>Rata-rata Interval Sebelum Gagal (${unit})</th>
                </tr>
            </thead>
            <tbody>`;

        transientIndices.forEach((origIdx, tIdx) => {
            const isStart = P0[origIdx] > 0;
            tableHtml += `
                <tr style="${isStart ? "background:#ecfdf5; font-weight:bold;" : ""}">
                    <td>State ${origIdx + 1} (${names[origIdx]}) ${isStart ? "&#9664; Awal" : ""}</td>
                    <td>${expectedSteps[tIdx].toFixed(2)} ${unit}</td>
                </tr>`;
        });
        tableHtml += `</tbody></table>`;
        stepsContainer.innerHTML = tableHtml;
    }

    // Ekspor Hasil ke CSV
    document.getElementById("btnExportCsv").addEventListener("click", () => {
        if (!lastCalculationSummary) return;
        const { data, rows, steadyN, alphas } = lastCalculationSummary;

        const csvLines = [];
        csvLines.push(`KALKULATOR RANTAI MARKOV DISKRIT - ${numStates} STATE (KELOMPOK 1 ITS)`);
        csvLines.push(`Satuan Interval,${data.unit}`);
        csvLines.push(`Toleransi Steady State,${data.tol}`);
        csvLines.push(`Interval Steady State,${steadyN !== null ? steadyN + " " + data.unit : "Belum tercapai"}`);
        csvLines.push("");

        csvLines.push("MATRIKS PELUANG TRANSISI (P)");
        csvLines.push(["Dari / Ke", ...data.names.map((nm, i) => `S${i + 1} (${nm})`)].join(","));
        data.P.forEach((row, i) => {
            csvLines.push([`S${i + 1} (${data.names[i]})`, ...row.map(v => v.toFixed(4))].join(","));
        });
        csvLines.push("");

        if (alphas) {
            csvLines.push("LIMITING VALUES (STEADY STATE PROBABILITIES)");
            csvLines.push(data.names.map((nm, i) => `P${i + 1} (${nm})`).join(","));
            csvLines.push(alphas.map(v => v.toFixed(4)).join(","));
            csvLines.push("");
        }

        csvLines.push("TABEL TDSP (TIME-DEPENDENT STATE PROBABILITIES)");
        csvLines.push(["Interval (n)", ...data.names.map((nm, i) => `P${i + 1} (${nm})`), "Max Delta P"].join(","));
        rows.forEach(r => {
            csvLines.push([
                r.n,
                ...r.probs.map(v => v.toFixed(4)),
                r.maxDiff === null ? "-" : r.maxDiff.toFixed(4)
            ].join(","));
        });

        const blob = new Blob([csvLines.join("\n")], { type: "text/csv;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = `Hasil_Markov_${numStates}State_Kelompok1.csv`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
    });

    document.getElementById("btnCalculate").addEventListener("click", runFullCalculation);
    inputPnStep.addEventListener("input", () => {
        const { names } = readInputs();
        updatePnMatrix(names);
    });

    buildInputForms();
});
