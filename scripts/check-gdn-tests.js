/* Runs the GDN proxy tests from the command line, the same way gdn-tests.html does, plus checks a browser cannot make.
 *
 *   node scripts/check-gdn-tests.js [localized host] [--all] [--strict] [--rules] [--origin URL] [--served-host HOST]
 *
 * --all shows passed checks too. --strict also fails on WARN and BLOCKED. --rules runs the checks that need GDN rules.
 * --origin and --served-host are for a proxy that runs locally. Exits with 1 if any check failed. */
"use strict";

var https = require("https");
var http = require("http");
var zlib = require("zlib");
var DOMParser = require("linkedom").DOMParser;
var T = require("../gdn-tests/runner.js").slGdnTests;

var args = process.argv.slice(2);
var host = "uk-b4c98df3d-ss0006.getsmartling.com";
var flags = {}, options = {};

for (var i = 0; i < args.length; i++) {
    if (args[i] === "--origin") {
        options.originBase = args[++i];
    } else if (args[i] === "--served-host") {
        options.servedHost = args[++i];
    } else if (/^--(all|strict|rules)$/.test(args[i])) {
        flags[args[i].slice(2)] = true;
    } else if (/^--/.test(args[i])) {
        console.error("unknown option " + args[i]);
        process.exit(2);
    } else {
        host = args[i];
    }
}
if (flags.rules) {
    options.rules = true;
}

var served = /^https?:\/\//.test(host) ? host : "https://" + host;

/* fetch() decodes bodies and hides redirects, so these go through http(s) directly */
function raw(path, headers) {
    return new Promise(function (resolve, reject) {
        (served.indexOf("https:") === 0 ? https : http).get(served + path, { headers: headers || {}, signal: AbortSignal.timeout(30000) }, function (r) {
            var chunks = [];
            r.on("data", function (c) { chunks.push(c); });
            r.on("end", function () { resolve({ status: r.statusCode, headers: r.headers, body: Buffer.concat(chunks) }); });
            r.on("error", reject);
        }).on("error", reject);
    });
}

function encoding(name, decode) {
    var path = T.DIR + "large.html";
    return Promise.all([raw(path), raw(path, { "Accept-Encoding": name })]).then(function (r) {
        var label = name + " compression", got = r[1].headers["content-encoding"];
        if (!got && name === "br") {
            return T.row("BLOCKED", label, "not offered by this host");
        }
        if (got !== name) {
            return T.row("FAIL", label, "Content-Encoding is " + got);
        }
        return decode(r[1].body).equals(r[0].body) ? T.row("PASS", label, r[1].body.length + " of " + r[0].body.length + " bytes")
            : T.row("FAIL", label, "the body differs from the uncompressed one");
    });
}

options.extra = function () {
    return Promise.all([
        encoding("gzip", zlib.gunzipSync),
        encoding("br", zlib.brotliDecompressSync),
        raw("/url-translation").then(function (r) {
            var want = served + "/url-translation/";
            return r.status === 301 && r.headers.location === want ? T.row("PASS", "redirect", "stays on the localized host")
                : T.row("FAIL", "redirect", "HTTP " + r.status, want, r.headers.location);
        })
    ]);
};

function short(v) {
    var s = String(v);
    return s.length > 160 ? s.slice(0, 160) + "..." : s;
}

console.log("Localized: " + served + "\nOrigin:    " + (options.originBase || T.ORIGIN) + "\n");
T.runAll(served, function (html) {
    return new DOMParser().parseFromString(html, "text/html");
}, function () {}, options).then(function (groups) {
    var rows = [];
    groups.forEach(function (g) {
        var s = g.summary;
        console.log(s.status + "  " + g.title + ": " + s.PASS + " pass, " + s.WARN + " warn, " + s.BLOCKED + " blocked, " + s.FAIL + " fail");
        g.rows.forEach(function (r) {
            rows.push(r);
            if (r.status !== "PASS" || flags.all) {
                console.log("      " + r.status + " " + r.label + ": " + r.note
                    + (r.status === "FAIL" && r.origin !== undefined ? "\n           origin: " + short(r.origin) : "")
                    + (r.status === "FAIL" && r.served !== undefined ? "\n           served: " + short(r.served) : ""));
            }
        });
    });
    var c = T.summarize(rows);
    console.log("\n" + c.PASS + " pass, " + c.WARN + " warn, " + c.BLOCKED + " blocked, " + c.FAIL + " fail");
    process.exitCode = c.FAIL || (flags.strict && (c.WARN || c.BLOCKED)) ? 1 : 0;
}).catch(function (e) {
    console.error("FAIL " + e.message);
    process.exitCode = 1;
});
