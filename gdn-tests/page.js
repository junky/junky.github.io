/* gdn-tests.html: runs the tests with runner.js and shows the results */
(function () {
    "use strict";

    var T = window.slGdnTests;
    var BADGES = { PASS: "bg-success", WARN: "bg-warning text-dark", BLOCKED: "bg-secondary", FAIL: "bg-danger" };
    var results = document.getElementById("gdn-tests-results");
    var total = document.getElementById("gdn-tests-total");
    var button = document.getElementById("gdn-tests-run");
    var localized = window.location.origin !== T.ORIGIN && !/^(localhost|127\.0\.0\.1)$/.test(window.location.hostname);

    function el(tag, className, text) {
        var e = document.createElement(tag);
        e.className = className || "";
        if (text !== undefined) {
            e.textContent = text;
        }
        return e;
    }

    function cut(value) {
        var s = value === undefined || value === null ? "" : String(value);
        return s.length > 200 ? s.slice(0, 200) + "..." : s;
    }

    function render(group) {
        var section = el("section", "mb-4");
        var head = el("h2", "h6");
        var table = el("table", "table table-sm table-bordered small");
        var body = el("tbody");

        head.appendChild(el("span", "badge me-2 " + BADGES[group.summary.status], group.summary.status));
        head.appendChild(document.createTextNode(group.title + " "));
        if (group.file) {
            var a = el("a", "small", group.file);
            a.href = T.DIR + group.file;
            head.appendChild(a);
        }
        group.rows.forEach(function (r) {
            var tr = el("tr");
            var status = el("td");
            status.appendChild(el("span", "badge " + BADGES[r.status], r.status));
            tr.appendChild(status);
            [r.label, r.note, cut(r.origin), cut(r.served)].forEach(function (text) {
                tr.appendChild(el("td", "text-break", text));
            });
            body.appendChild(tr);
        });
        table.appendChild(body);
        section.appendChild(head);
        section.appendChild(table);
        results.appendChild(section);
    }

    function run() {
        button.disabled = true;
        results.textContent = "";
        total.textContent = "Running...";
        T.runAll("", function (html) {
            return new DOMParser().parseFromString(html, "text/html");
        }, render).then(function (groups) {
            var c = T.summarize([].concat.apply([], groups.map(function (g) { return g.rows; })));
            total.textContent = c.status + ": " + c.PASS + " pass, " + c.WARN + " warn, " + c.BLOCKED + " blocked, " + c.FAIL + " fail";
        }).catch(function (e) {
            total.textContent = "FAIL: " + e.message;
        }).then(function () {
            button.disabled = false;
        });
    }

    if (localized) {
        button.addEventListener("click", run);
        run();
    } else {
        button.disabled = true;
        total.textContent = "This is the original site. Open this page on a localized host to run the tests.";
    }
}());
