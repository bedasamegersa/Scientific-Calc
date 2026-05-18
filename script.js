(() => {
    "use strict";

    const expressionEl = document.getElementById("expression");
    const resultEl = document.getElementById("result");
    const historyPanel = document.getElementById("historyPanel");
    const historyList = document.getElementById("historyList");
    const historyToggle = document.getElementById("historyToggle");
    const clearHistoryBtn = document.getElementById("clearHistory");
    const degBtn = document.getElementById("degBtn");
    const radBtn = document.getElementById("radBtn");
    const themeToggle = document.getElementById("themeToggle");

    // State
    let angleMode = localStorage.getItem("angleMode") || "DEG"; // DEG | RAD
    let memoryValue = parseFloat(localStorage.getItem("memoryValue") || "0");
    let currentExpression = "";
    let lastAnswer = 0;
    let shiftMode = false;
    const history = JSON.parse(localStorage.getItem("calcHistory") || "[]");

    // Helpers
    const clampHistory = () => {
        while (history.length > 30) history.shift();
    };

    const setAngleMode = (mode) => {
        angleMode = mode;
        localStorage.setItem("angleMode", angleMode);
        degBtn.classList.toggle("chip--active", angleMode === "DEG");
        degBtn.setAttribute("aria-pressed", String(angleMode === "DEG"));
        radBtn.classList.toggle("chip--active", angleMode === "RAD");
        radBtn.setAttribute("aria-pressed", String(angleMode === "RAD"));
        renderPreview();
    };

    const toRadians = (x) => angleMode === "DEG" ? (x * Math.PI) / 180 : x;
    const fromRadians = (x) => angleMode === "DEG" ? (x * 180) / Math.PI : x;

    const formatNumber = (num) => {
        if (!isFinite(num)) return "∞";
        if (Math.abs(num) < 1e-8 && num !== 0) return num.toExponential(6);
        if (Math.abs(num) >= 1e10) return num.toExponential(6);
        const str = Number(num.toFixed(12)).toString();
        return str;
    };

    const pushHistory = (expr, res) => {
        history.push({
            expr,
            res
        });
        clampHistory();
        localStorage.setItem("calcHistory", JSON.stringify(history));
        renderHistory();
    };

    const renderHistory = () => {
        historyList.innerHTML = "";
        [...history].reverse().forEach((item) => {
            const li = document.createElement("li");
            const expr = document.createElement("div");
            expr.className = "history__expr";
            expr.textContent = item.expr;
            const res = document.createElement("div");
            res.className = "history__res";
            res.textContent = item.res;
            li.appendChild(expr);
            li.appendChild(res);
            li.addEventListener("click", () => {
                currentExpression = item.res; // reuse result
                renderPreview();
            });
            historyList.appendChild(li);
        });
    };

    const renderPreview = () => {
        expressionEl.textContent = currentExpression;
        try {
            const value = evaluate(currentExpression);
            if (currentExpression.trim() === "") {
                resultEl.textContent = "0";
            } else {
                resultEl.textContent = formatNumber(value);
            }
        } catch {
            resultEl.textContent = "";
        }
    };

    // Parser/Evaluator
    function evaluate(expr) {
        if (!expr) return 0;

        // Replace constants and symbols
        let s = expr
            .replace(/π/g, "PI")
            .replace(/÷/g, "/")
            .replace(/×/g, "*")
            .replace(/−/g, "-")
            .replace(/,/g, "");

        // tokens: numbers, operators, parentheses, functions
        const tokens = tokenize(s);
        const rpn = shuntingYard(tokens);
        return evalRpn(rpn);
    }

    function tokenize(input) {
        const tokens = [];
        const regex = /\s+|([0-9]*\.?[0-9]+(?:e[+-]?[0-9]+)?)|([A-Za-z_]+)|([()+\-*/^%,])/gy;
        let m;
        while ((m = regex.exec(input)) !== null) {
            if (m[0].trim() === "") continue;
            if (m[1]) tokens.push({
                type: "num",
                value: parseFloat(m[1])
            });
            else if (m[2]) tokens.push({
                type: "id",
                value: m[2].toLowerCase()
            });
            else if (m[3]) tokens.push({
                type: "op",
                value: m[3]
            });
        }
        return tokens;
    }

    const precedence = {
        "+": 2,
        "-": 2,
        "*": 3,
        "/": 3,
        "%": 3,
        "^": 4
    };
    const rightAssoc = {
        "^": true
    };

    function shuntingYard(tokens) {
        const output = [];
        const stack = [];
        let prevToken = null;

        for (let i = 0; i < tokens.length; i++) {
            const t = tokens[i];
            if (t.type === "num") {
                output.push(t);
            } else if (t.type === "id") {
                const next = tokens[i + 1];
                if (next && next.type === 'op' && next.value === '(') {
                    // function call: push id to stack tagged as function
                    stack.push({
                        type: 'func',
                        value: t.value
                    });
                } else {
                    // zero-arg function/constant like pi, e, rand
                    output.push({
                        type: 'func',
                        value: t.value
                    });
                }
            } else if (t.type === "op") {
                if (t.value === "(") {
                    stack.push(t);
                } else if (t.value === ")") {
                    while (stack.length && stack[stack.length - 1].value !== "(") {
                        output.push(stack.pop());
                    }
                    stack.pop(); // pop '('
                    // if a function is on top, pop it to output (function application)
                    if (stack.length && stack[stack.length - 1].type === 'func') {
                        output.push(stack.pop());
                    }
                } else if (t.value === ",") {
                    // argument separator - pop until '('
                    while (stack.length && stack[stack.length - 1].value !== "(") {
                        output.push(stack.pop());
                    }
                } else {
                    // unary +/-
                    let op = t.value;
                    if ((op === "+" || op === "-") && (!prevToken || (prevToken.type === "op" && prevToken.value !== ")"))) {
                        // treat unary as 0 +/- x
                        output.push({
                            type: "num",
                            value: 0
                        });
                    }

                    while (
                        stack.length &&
                        stack[stack.length - 1].type === "op" &&
                        stack[stack.length - 1].value !== "(" &&
                        ((rightAssoc[op] && precedence[op] < precedence[stack[stack.length - 1].value]) ||
                            (!rightAssoc[op] && precedence[op] <= precedence[stack[stack.length - 1].value]))
                    ) {
                        output.push(stack.pop());
                    }
                    stack.push({
                        type: "op",
                        value: op
                    });
                }
            }
            prevToken = t;
        }
        while (stack.length) output.push(stack.pop());
        return output;
    }

    function evalRpn(rpn) {
        const st = [];
        for (const t of rpn) {
            if (t.type === "num") st.push(t.value);
            else if (t.type === "op") {
                const b = st.pop();
                const a = st.pop();
                switch (t.value) {
                    case "+":
                        st.push(a + b);
                        break;
                    case "-":
                        st.push(a - b);
                        break;
                    case "*":
                        st.push(a * b);
                        break;
                    case "/":
                        st.push(a / b);
                        break;
                    case "%":
                        st.push(a % b);
                        break;
                    case "^":
                        st.push(Math.pow(a, b));
                        break;
                }
            } else if (t.type === "func") {
                const fn = t.value;
                // Unary functions by default; some binary like mod, log base handled specially
                switch (fn) {
                    case "pi":
                        st.push(Math.PI);
                        break;
                    case "e":
                        st.push(Math.E);
                        break;
                    case "sqrt":
                        st.push(Math.sqrt(st.pop()));
                        break;
                    case "cbrt":
                        st.push(Math.cbrt(st.pop()));
                        break;
                    case "abs":
                        st.push(Math.abs(st.pop()));
                        break;
                    case "exp":
                        st.push(Math.exp(st.pop()));
                        break;
                    case "tenpow":
                        st.push(Math.pow(10, st.pop()));
                        break;
                    case "pow2": {
                        const x = st.pop();
                        st.push(x * x);
                        break;
                    }
                    case "pow3": {
                        const x = st.pop();
                        st.push(x * x * x);
                        break;
                    }
                    case "sign": {
                        const x = st.pop();
                        st.push(-x);
                        break;
                    }
                    case "inv": {
                        const x = st.pop();
                        st.push(1 / x);
                        break;
                    }
                    case "percent": {
                        const x = st.pop();
                        st.push(x / 100);
                        break;
                    }
                    case "mod": {
                        const b = st.pop();
                        const a = st.pop();
                        st.push(a % b);
                        break;
                    }
                    case "ln":
                        st.push(Math.log(st.pop()));
                        break;
                    case "log":
                        st.push(Math.log10(st.pop()));
                        break;
                    case "sin": {
                        const x = st.pop();
                        st.push(Math.sin(toRadians(x)));
                        break;
                    }
                    case "cos": {
                        const x = st.pop();
                        st.push(Math.cos(toRadians(x)));
                        break;
                    }
                    case "tan": {
                        const x = st.pop();
                        st.push(Math.tan(toRadians(x)));
                        break;
                    }
                    case "asin": {
                        const x = st.pop();
                        st.push(fromRadians(Math.asin(x)));
                        break;
                    }
                    case "acos": {
                        const x = st.pop();
                        st.push(fromRadians(Math.acos(x)));
                        break;
                    }
                    case "atan": {
                        const x = st.pop();
                        st.push(fromRadians(Math.atan(x)));
                        break;
                    }
                    case "factorial": {
                        let n = st.pop();
                        if (n < 0) {
                            st.push(NaN);
                            break;
                        }
                        if (Math.floor(n) !== n) {
                            st.push(gamma(n + 1));
                            break;
                        }
                        let r = 1;
                        for (let i = 2; i <= n; i++) r *= i;
                        st.push(r);
                        break;
                    }
                    case "rand":
                        st.push(Math.random());
                        break;
                    default:
                        throw new Error("Unknown func: " + fn);
                }
            }
        }
        if (st.length !== 1) throw new Error("Bad expression");
        return st[0];
    }

    // Lanczos approximation for Gamma function for non-integers
    function gamma(z) {
        const g = 7;
        const p = [
            0.99999999999980993,
            676.5203681218851,
            -1259.1392167224028,
            771.32342877765313,
            -176.61502916214059,
            12.507343278686905,
            -0.13857109526572012,
            9.9843695780195716e-6,
            1.5056327351493116e-7
        ];
        if (z < 0.5) return Math.PI / (Math.sin(Math.PI * z) * gamma(1 - z));
        z -= 1;
        let x = p[0];
        for (let i = 1; i < g + 2; i++) x += p[i] / (z + i);
        const t = z + g + 0.5;
        return Math.sqrt(2 * Math.PI) * Math.pow(t, z + 0.5) * Math.exp(-t) * x;
    }

    // UI interactions
    function insertText(text) {
        currentExpression += String(text);
        renderPreview();
    }

    function applyFn(name) {
        // SHIFT flips primary trig to inverse
        if (shiftMode) {
            if (name === 'sin') name = 'asin';
            else if (name === 'cos') name = 'acos';
            else if (name === 'tan') name = 'atan';
        }
        insertText(name + "(");
    }

    function setConst(name) {
        insertText(name);
    }

    function setOp(op) {
        insertText(op);
    }

    function setNum(n) {
        insertText(n);
    }

    function backspace() {
        currentExpression = currentExpression.slice(0, -1);
        renderPreview();
    }

    function clearAll() {
        currentExpression = "";
        renderPreview();
    }

    function clearEntry() {
        // remove last number or identifier
        const m = /([A-Za-z_]+|[0-9]*\.?[0-9]+(?:e[+-]?[0-9]+)?)$/i;
        currentExpression = currentExpression.replace(m, "");
        // if ends with operator or parentheses/comma, trim one char
        if (/([()+\-*/^%,])$/.test(currentExpression)) {
            currentExpression = currentExpression.slice(0, -1);
        }
        renderPreview();
    }

    function computeEquals() {
        try {
            const value = evaluate(currentExpression);
            const resStr = formatNumber(value);
            pushHistory(currentExpression, resStr);
            lastAnswer = value;
            currentExpression = resStr;
            renderPreview();
        } catch (e) {
            resultEl.textContent = "Error";
        }
    }

    // Memory operations
    function memoryClear() {
        memoryValue = 0;
        localStorage.setItem("memoryValue", String(memoryValue));
    }

    function memoryRecall() {
        insertText(formatNumber(memoryValue));
    }

    function memoryStore() {
        try {
            memoryValue = evaluate(currentExpression) || 0;
        } catch {
            memoryValue = 0;
        }
        localStorage.setItem("memoryValue", String(memoryValue));
    }

    function memoryPlus() {
        try {
            memoryValue += evaluate(currentExpression) || 0;
        } catch {}
        localStorage.setItem("memoryValue", String(memoryValue));
    }

    function memoryMinus() {
        try {
            memoryValue -= evaluate(currentExpression) || 0;
        } catch {}
        localStorage.setItem("memoryValue", String(memoryValue));
    }

    // Event wiring
    function setupButtons() {
        document.querySelectorAll('.key').forEach((btn) => {
            btn.addEventListener('pointermove', (e) => {
                const rect = btn.getBoundingClientRect();
                btn.style.setProperty('--x', `${((e.clientX - rect.left) / rect.width) * 100}%`);
                btn.style.setProperty('--y', `${((e.clientY - rect.top) / rect.height) * 100}%`);
            });
            btn.addEventListener('pointerdown', () => btn.classList.add('key--pressed'));
            btn.addEventListener('pointerup', () => btn.classList.remove('key--pressed'));
            btn.addEventListener('pointerleave', () => btn.classList.remove('key--pressed'));
        });

        document.querySelectorAll('[data-num]').forEach((b) => b.addEventListener('click', () => setNum(b.getAttribute('data-num'))));
        document.querySelectorAll('[data-op]').forEach((b) => b.addEventListener('click', () => setOp(b.getAttribute('data-op'))));
        document.querySelectorAll('[data-insert]').forEach((b) => b.addEventListener('click', () => insertText(b.getAttribute('data-insert'))));
        document.querySelectorAll('[data-fn]').forEach((b) => b.addEventListener('click', () => applyFn(b.getAttribute('data-fn'))));
        document.querySelectorAll('[data-const]').forEach((b) => b.addEventListener('click', () => setConst(b.getAttribute('data-const'))));

        // no-op: ensure equals wired via data-action handler above

        document.querySelectorAll('[data-action]').forEach((b) => {
            b.addEventListener('click', () => {
                const a = b.getAttribute('data-action');
                switch (a) {
                    case 'equals':
                        computeEquals();
                        break;
                    case 'enter':
                        computeEquals();
                        break;
                    case 'backspace':
                        backspace();
                        break;
                    case 'clear':
                        clearAll();
                        break;
                    case 'clear-entry':
                        clearEntry();
                        break;
                    case 'ans':
                        insertText(String(formatNumber(lastAnswer)));
                        break;
                    case 'mc':
                        memoryClear();
                        break;
                    case 'mr':
                        memoryRecall();
                        break;
                    case 'ms':
                        memoryStore();
                        break;
                    case 'mplus':
                        memoryPlus();
                        break;
                    case 'mminus':
                        memoryMinus();
                        break;
                    case 'shift':
                        shiftMode = !shiftMode;
                        b.setAttribute('aria-pressed', String(shiftMode));
                        toggleInverseLabels(shiftMode);
                        break;
                }
            });
        });

        degBtn.addEventListener('click', () => setAngleMode('DEG'));
        radBtn.addEventListener('click', () => setAngleMode('RAD'));

        historyToggle.addEventListener('click', () => {
            const isHidden = historyPanel.hasAttribute('hidden');
            if (isHidden) historyPanel.removeAttribute('hidden');
            else historyPanel.setAttribute('hidden', '');
            historyToggle.setAttribute('aria-expanded', String(isHidden));
        });
        clearHistoryBtn.addEventListener('click', () => {
            history.length = 0;
            localStorage.setItem('calcHistory', JSON.stringify(history));
            renderHistory();
        });

        themeToggle.addEventListener('click', () => {
            document.body.classList.toggle('light');
            const isLight = document.body.classList.contains('light');
            themeToggle.textContent = isLight ? '☀' : '🌙';
            localStorage.setItem('theme', isLight ? 'light' : 'dark');
        });
    }

    function toggleInverseLabels(active) {
        const map = [{
                fn: 'sin',
                alt: 'asin',
                label: active ? 'sin⁻¹' : 'sin'
            },
            {
                fn: 'cos',
                alt: 'acos',
                label: active ? 'cos⁻¹' : 'cos'
            },
            {
                fn: 'tan',
                alt: 'atan',
                label: active ? 'tan⁻¹' : 'tan'
            },
        ];
        map.forEach(({
            fn,
            alt,
            label
        }) => {
            const btn = document.querySelector(`[data-fn="${active ? alt : fn}"]`) || document.querySelector(`[data-fn="${fn}"]`);
            if (btn) btn.textContent = label;
        });
    }

    // Keyboard support
    function setupKeyboard() {
        window.addEventListener('keydown', (e) => {
            if (e.key === 'Shift') shiftMode = true;
            if (e.key === 'Enter' || e.key === '=') {
                e.preventDefault();
                computeEquals();
                return;
            }
            if (e.key === 'Backspace') {
                e.preventDefault();
                backspace();
                return;
            }
            if (e.key === 'Escape') {
                e.preventDefault();
                clearAll();
                return;
            }

            const map = {
                '+': '+',
                '-': '-',
                '*': '*',
                '/': '/',
                '^': '^',
                '%': '%',
                '(': '(',
                ')': ')',
                '.': '.',
                ',': ',',
            };
            if (e.key.toLowerCase() === 'x') {
                insertText('*');
                return;
            }
            if (map[e.key]) {
                insertText(map[e.key]);
                return;
            }
            if (/[0-9]/.test(e.key)) {
                insertText(e.key);
                return;
            }

            // quick funcs
            if (e.key.toLowerCase() === 's') {
                insertText((shiftMode ? 'asin' : 'sin') + '(');
                return;
            }
            if (e.key.toLowerCase() === 'c') {
                insertText((shiftMode ? 'acos' : 'cos') + '(');
                return;
            }
            if (e.key.toLowerCase() === 't') {
                insertText((shiftMode ? 'atan' : 'tan') + '(');
                return;
            }
            if (e.key.toLowerCase() === 'l') {
                insertText('ln(');
                return;
            }
            if (e.key.toLowerCase() === 'g') {
                insertText('log(');
                return;
            }
            if (e.key.toLowerCase() === 'r') {
                insertText('sqrt(');
                return;
            }
            if (e.key.toLowerCase() === 'p') {
                insertText('pi');
                return;
            }
        });
        window.addEventListener('keyup', (e) => {
            if (e.key === 'Shift') shiftMode = false;
        });
    }

    // Initialize
    function init() {
        // Theme
        const savedTheme = localStorage.getItem('theme');
        if (savedTheme === 'light') {
            document.body.classList.add('light');
            themeToggle.textContent = '☀';
        } else {
            themeToggle.textContent = '🌙';
        }

        renderHistory();
        setAngleMode(angleMode);
        setupButtons();
        setupKeyboard();
        renderPreview();
    }

    init();
})();