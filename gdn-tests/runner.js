/* Runs the GDN proxy tests in /gdn-tests/. Every test file is fetched from the origin, from the localized host, and from
 * the localized host in debug mode (edit mode 3), where the proxy marks every string it extracts. Used by gdn-tests.html
 * and by scripts/check-gdn-tests.js.
 *
 * PASS     works
 * WARN     the string is extracted, but it has no translation in the project yet
 * BLOCKED  cannot be tested: a rule of the project turns the feature off, or the rule it needs is not installed
 * FAIL     anything else, including a string that should be translated and is not even extracted
 *
 * A check is an element with data-gdn="kind|label". See README.md in this directory for the kinds. */
/* global module */
(function (root) {
    "use strict";

    var ORIGIN_HOST = ["junky", "github", "io"].join(".");      // split so that the proxy does not rewrite it
    var ORIGIN = "https://" + ORIGIN_HOST;
    var DIR = "/gdn-tests/";
    var KEY = ["Swa", "ps"].join("");                           // published in the project, must always be translated
    var TIMEOUT = 30000;
    var MARK = "STRING TRANSLATE BEGIN";

    /* Set to true once the rules from README.md are installed: their checks then fail instead of being blocked */
    var RULES_INSTALLED = true;

    var HTML_FILES = [
        { file: "html.html", title: "HTML: text, attributes, meta tags, variants" },
        { file: "markers.html", title: "Markers: notranslate, opaque, hide, split, swap" },
        { file: "links.html", title: "Link rewriting" },
        { file: "embedded.html", title: "JSON and JavaScript inside HTML" },
        { file: "large.html", title: "Large page: strings on chunk boundaries" },
        { file: "rules.html", title: "Features that need GDN rules" }
    ];

    function row(status, label, note, origin, served) {
        return { status: status, label: label, note: note, origin: origin, served: served };
    }

    function squash(s) {
        return s === null || s === undefined ? s : s.replace(/\s+/g, " ").trim();
    }

    function tagNames(el) {
        return Array.prototype.map.call(el.querySelectorAll("*"), function (e) {
            return e.tagName.toLowerCase();
        }).join(" ");
    }

    /* The origin text with the published string translated */
    function translateKey(s, translatedKey) {
        return s.split(KEY).join(translatedKey);
    }

    /* Signs of a damaged text: entities escaped twice, broken UTF-8 */
    function damage(s) {
        var m = /&(amp|lt|gt|quot|euro|#\d+|#x[0-9a-f]+);|\ufffd|[\u00c3\u00d0\u00d1][\u0080-\u00bf]/i.exec(s);
        return m ? "damaged text: " + m[0] : null;
    }

    function read(el, attr) {
        return !el ? undefined : squash(attr ? el.getAttribute(attr) : el.textContent);
    }

    function hashes(s) {
        return (s.match(/HASH:[0-9a-f]{32}/g) || []);
    }

    /* Same structure and values, except that strings may be translated. Reports the paths of the translated ones. */
    function compareJson(o, s, path, res) {
        if (typeof o === "string" && typeof s === "string") {
            if (o !== s) {
                res.translated.push(path);
                if (s !== translateKey(o, res.translatedKey)) {
                    res.problems.push(path + " is " + JSON.stringify(s));
                }
            }
        } else if (o === null || typeof o !== "object") {
            if (o !== s) {
                res.problems.push(path + " is " + JSON.stringify(s) + " instead of " + JSON.stringify(o));
            }
        } else if (s === null || typeof s !== "object" || Object.keys(s).join() !== Object.keys(o).join()) {
            res.problems.push((path || "the root") + " has other keys");
        } else {
            Object.keys(o).forEach(function (key) {
                compareJson(o[key], s[key], path ? path + "." + key : key, res);
            });
        }
        return res;
    }

    function checkJson(label, originText, servedText, expected, translatedKey) {
        var o, s, res;
        try {
            o = JSON.parse(originText);
            s = JSON.parse(servedText);
        } catch (e) {
            return row("FAIL", label, "not valid JSON: " + e.message, originText, servedText);
        }
        res = compareJson(o, s, "", { problems: [], translated: [], translatedKey: translatedKey });
        if (res.problems.length === 0 && res.translated.join() !== expected.join()) {
            res.problems.push("translated: " + (res.translated.join(", ") || "nothing") + "; expected: " + expected.join(", "));
        }
        return res.problems.length ? row("FAIL", label, res.problems.join("; "), originText, servedText)
            : row("PASS", label, "translated only " + expected.join(", "));
    }

    /* Expected paths for the inline JSON blocks: the keys listed in sl_translate */
    function inlineJsonPaths(text) {
        var data = JSON.parse(text);
        return data.sl_translate.split(/,\s*/).filter(function (key) {
            return key in data;
        });
    }

    function checkInlineJs(label, originText, servedText, translatedKey) {
        var o, s;
        try {
            o = new Function(originText + ";return gdnInline;")();
            s = new Function(servedText + ";return gdnInline;")();
        } catch (e) {
            return row("FAIL", label, "the script is broken: " + e.message, originText, servedText);
        }
        if (s.title !== translatedKey) {
            return row("FAIL", label, "marked string is not translated right", o.title, s.title);
        }
        return s.code === o.code && String(s.re) === String(o.re) && s.tpl === o.tpl
            ? row("PASS", label, "only the marked string is translated")
            : row("FAIL", label, "code outside the markers changed", originText, servedText);
    }

    /* want is the start of the expected translation, or null if it is not known (new strings may get any translation).
     * keep lists what any translation must contain. */
    function checkTranslated(label, o, s, debugHtml, strict, want, keep) {
        var lost;
        if (s === undefined || s === null || s === "") {
            return row("FAIL", label, "missing or empty", o, s);
        }
        if (damage(s)) {
            return row("FAIL", label, damage(s), o, s);
        }
        lost = keep.filter(function (part) { return s.indexOf(part) === -1; });
        if (lost.length) {
            return row("FAIL", label, "lost in the served text: " + lost.join(" "), o, s);
        }
        if (s !== o) {
            return want && s.indexOf(want) !== 0 ? row("FAIL", label, "expected " + want, o, s)
                : row("PASS", label, "translated", o, s);
        }
        if (debugHtml.indexOf(MARK) === -1) {
            return row("FAIL", label, "not extracted by the parser", o, s);
        }
        return strict ? row("FAIL", label, "extracted, but its published translation is not used", o, s)
            : row("WARN", label, "extracted, no translation yet", o, s);
    }

    function checkElement(el, i, ctx) {
        var parts = el.getAttribute("data-gdn").split("|");
        var kind = parts[0], label = parts[1];
        var attr = el.getAttribute("data-gdn-attr"), sel = el.getAttribute("data-gdn-sel");
        var needs = (el.getAttribute("data-gdn-needs") || "").split(" ");
        var servedEl = ctx.served[i], debugEl = ctx.debug[el.getAttribute("data-gdn")];
        var target = sel ? el.querySelector(sel) : el;
        var o, s, debugHtml, want, translatedKey, found;

        if (needs.indexOf("rules") !== -1 && !ctx.rulesInstalled) {
            return row("BLOCKED", label, "its GDN rule is not installed");
        }
        if ((kind === "link" || needs.indexOf("rewrite") !== -1) && ctx.norewrite) {
            return row("BLOCKED", label, "the project has a norewrite rule for all URLs");
        }
        if (!servedEl || servedEl.getAttribute("data-gdn") !== el.getAttribute("data-gdn")) {
            return row("FAIL", label, "the element is missing from the served page");
        }
        if (kind === "gone") {
            return !target ? row("FAIL", label, "the origin page has no " + sel)
                : servedEl.querySelector(sel) ? row("FAIL", label, "still in the served page")
                : row("PASS", label, "cut out");
        }

        o = read(target, attr);
        s = read(sel ? servedEl.querySelector(sel) : servedEl, attr);
        debugHtml = !debugEl ? "" : attr ? debugEl.getAttribute(attr) || "" : debugEl.innerHTML;

        if (kind === "tr" || kind === "ext") {
            found = el.getAttribute("data-gdn-has");
            if (found && !servedEl.querySelector(found)) {
                return row("FAIL", label, found + " is lost", el.innerHTML, servedEl.innerHTML);
            }
            want = o === KEY ? ctx.translatedKey : ctx.lang === "uk" ? el.getAttribute("data-gdn-uk") : null;
            return checkTranslated(label, o, s, debugHtml, kind === "tr", want,
                                   (el.getAttribute("data-gdn-keep") || "").split(" ").filter(Boolean));
        }
        if (kind === "same") {
            if (!attr) {
                o = squash(el.innerHTML);
                s = squash(servedEl.innerHTML);
            }
            return o === s ? row("PASS", label, "unchanged") : row("FAIL", label, "changed, must stay as it is", o, s);
        }
        if (kind === "shape" || kind === "split") {
            if (tagNames(el) !== tagNames(servedEl)) {
                return row("FAIL", label, "tags changed", el.innerHTML, servedEl.innerHTML);
            }
            want = translateKey(o, ctx.translatedKey);
            return s === want ? row("PASS", label, "translated, tags kept", o, s)
                : row("FAIL", label, "expected " + want, o, s);
        }
        if (kind === "variant") {
            found = hashes(debugHtml);
            return found.length === 2 && found[0] !== found[1] ? row("PASS", label, "two different strings")
                : row("FAIL", label, "expected two different string hashes", undefined, found.join(" "));
        }
        if (kind === "link") {
            if (el.tagName === "SCRIPT") {      // the proxy writes JSON without spaces
                o = JSON.stringify(JSON.parse(o));
                s = JSON.stringify(JSON.parse(s));
            }
            want = o.split("//" + ORIGIN_HOST).join("//" + ctx.servedHost);
            return s === want ? row("PASS", label, "points to the localized host", o, s)
                : row("FAIL", label, "expected " + want, o, s);
        }
        if (kind === "is") {
            want = el.getAttribute("data-gdn-value");
            translatedKey = ctx.translatedKey;
            want = want === "@" + KEY ? translatedKey : want;
            return s === want ? row("PASS", label, "rewritten", o, s) : row("FAIL", label, "expected " + want, o, s);
        }
        if (kind === "rows") {
            var a = el.querySelectorAll("tr"), b = servedEl.querySelectorAll("tr"), bad = [];
            Array.prototype.forEach.call(a, function (tr, n) {
                var t = b[n];
                if (!t || t.id !== tr.id || t.children.length !== 2 || t.children[0].textContent !== ctx.translatedKey
                        || t.children[1].textContent !== tr.children[1].textContent) {
                    bad.push(tr.id);
                }
            });
            return a.length === b.length && bad.length === 0 ? row("PASS", label, a.length + " rows are right")
                : row("FAIL", label, bad.length + " wrong rows, first: " + bad.slice(0, 5).join(" "), a.length, b.length);
        }
        if (kind === "json") {
            return checkJson(label, el.textContent, servedEl.textContent, inlineJsonPaths(el.textContent), ctx.translatedKey);
        }
        if (kind === "js") {
            return checkInlineJs(label, el.textContent, servedEl.textContent, ctx.translatedKey);
        }
        return row("FAIL", label, "unknown kind " + kind);
    }

    /* Without cookies: a debug mode request sets a cookie that would turn debug mode on for all later requests, and for
     * other localized sites of the visitor */
    function get(url, options) {
        return fetch(url, Object.assign({ cache: "no-store", credentials: "omit", signal: AbortSignal.timeout(TIMEOUT) }, options)).then(function (r) {
            return r.arrayBuffer().then(function (body) {
                return { status: r.status, url: r.url, headers: r.headers, body: body, text: new TextDecoder().decode(body) };
            });
        });
    }

    function checks(doc) {
        return doc.querySelectorAll("[data-gdn]");
    }

    /* By label: debug mode puts excluded and hidden elements into comments, so positions differ from the normal page */
    function checksByLabel(doc) {
        var found = {};
        Array.prototype.forEach.call(checks(doc), function (el) { found[el.getAttribute("data-gdn")] = el; });
        return found;
    }

    /* The project-wide state every other test depends on, read from a page in debug mode */
    function preflight(served) {
        return Promise.all([get(served + DIR + "markers.html?smartling_editMode=3"), get(served + DIR + "markers.html")])
            .then(function (r) {
                var text = r[0].text;
                var key = /HASH:920489e28903f5a7e6ecdb8c633a86a3 \]-->([^<]+)<!--/.exec(text);
                var pick = function (name) {
                    var m = new RegExp(name + ": *([^\\s]+)").exec(text);
                    return m ? m[1] : "unknown";
                };
                var state = {
                    norewrite: /NOREWRITE RULE: \.\*/.test(text),
                    noingest: /NOINGEST RULE: \.\*/.test(text),
                    translatedKey: key ? key[1].trim() : undefined,
                    site: pick("site_id"), pinchVersion: pick("pinch_version"), hostname: pick("hostname")
                };
                state.rows = [
                    text.indexOf("SMARTLING EDITMODE: 3") !== -1 ? row("PASS", "debug mode", "works")
                        : row("FAIL", "debug mode", "edit mode 3 does not work, extraction cannot be checked"),
                    /EDITMODE|STRING TRANSLATE/.test(r[1].text)
                        ? row("FAIL", "debug mode is off for visitors", "debug comments in a normal page")
                        : row("PASS", "debug mode is off for visitors", "no debug comments"),
                    state.translatedKey && state.translatedKey !== KEY
                        ? row("PASS", "published translation", "is served", KEY, state.translatedKey)
                        : row("FAIL", "published translation", "the string all tests rely on is not translated"),
                    state.norewrite ? row("BLOCKED", "rewriting", "off: norewrite rule for all URLs")
                        : row("PASS", "rewriting", "on"),
                    state.noingest ? row("BLOCKED", "ingestion", "off: noingest rule for all URLs")
                        : row("PASS", "ingestion", "on. New strings themselves must be looked up in the dashboard")
                ];
                return state;
            });
    }

    function testHtml(entry, served, state, parse, options) {
        var path = DIR + entry.file;
        return Promise.all([get((options.originBase || ORIGIN) + path), get(served + path),
                            get(served + path + "?smartling_editMode=3")]).then(function (r) {
            var bad = r.filter(function (x) { return x.status !== 200; })[0];
            if (bad) {
                return [row("FAIL", "fetch", "HTTP " + bad.status + " for " + bad.url)];
            }
            var servedDoc = parse(r[1].text);
            var ctx = {
                lang: (servedDoc.documentElement.getAttribute("lang") || "").slice(0, 2),
                served: checks(servedDoc), debug: checksByLabel(parse(r[2].text)),
                norewrite: state.norewrite, translatedKey: state.translatedKey,
                servedHost: options.servedHost || new URL(served || root.location.href).host,
                rulesInstalled: options.rules === undefined ? RULES_INSTALLED : options.rules
            };
            return Array.prototype.map.call(checks(parse(r[0].text)), function (el, i) {
                return checkElement(el, i, ctx);
            });
        });
    }

    /* Files that are not HTML pages */
    function testFiles(served, state, parse, options) {
        var base = (options.originBase || ORIGIN) + DIR;
        var rules = options.rules === undefined ? RULES_INSTALLED : options.rules;
        function pair(file) {
            return Promise.all([get(base + file), get(served + DIR + file)]);
        }
        return Promise.all([
            pair("content.json").then(function (r) {
                return checkJson("JSON file: only the keys in sl_translate", r[0].text, r[1].text,
                                 ["title", "html", "items.0", "items.1", "nested.title"], state.translatedKey);
            }),
            pair("image.png").then(function (r) {
                var a = new Uint8Array(r[0].body), b = new Uint8Array(r[1].body);
                return a.length === b.length && a.every(function (x, i) { return x === b[i]; })
                    ? row("PASS", "image", a.length + " identical bytes")
                    : row("FAIL", "image", "bytes differ", a.length, b.length);
            }),
            !rules ? row("BLOCKED", "XML file", "its GDN rule is not installed") : pair("content.xml").then(function (r) {
                var want = r[0].text.split(KEY).join(state.translatedKey);
                var norm = function (s) {       // different spellings of the same XML
                    return s.replace(/\s+/g, "").replace("<empty></empty>", "<empty/>").replace(/&#60;/g, "&lt;")
                        .replace(/&#38;/g, "&amp;")
                        .replace(/lang="[\w-]+-x-mtfrom-\w+"/g, "");      // marks a machine translation
                };
                return norm(r[1].text) === norm(want) ? row("PASS", "XML file", "translated, markup kept")
                    : row("FAIL", "XML file", "differs from the expected text", want, r[1].text);
            }),
            !rules ? row("BLOCKED", "plain text file", "its GDN rule is not installed") : pair("content.txt").then(function (r) {
                return r[1].text.trim() === state.translatedKey ? row("PASS", "plain text file", "translated")
                    : row("FAIL", "plain text file", "not translated", r[0].text, r[1].text);
            })
        ]);
    }

    function httpChecks(served, options) {
        var page = served + DIR + "html.html", json = served + DIR + "content.json", image = served + DIR + "image.png";
        var originBase = options.originBase || ORIGIN;
        return Promise.all([
            get(served + DIR + "no-such-page.html").then(function (r) {
                return r.status === 404 ? row("PASS", "404 stays 404", "") : row("FAIL", "404 stays 404", "HTTP " + r.status);
            }),
            get(page, { method: "HEAD" }).then(function (r) {
                return r.status === 200 && r.body.byteLength === 0 ? row("PASS", "HEAD", "200, no body")
                    : row("FAIL", "HEAD", "HTTP " + r.status + ", " + r.body.byteLength + " bytes");
            }),
            Promise.all([get(originBase + DIR + "image.png"), get(image, { headers: { Range: "bytes=0-9" } })]).then(function (r) {
                var head = new Uint8Array(r[0].body).slice(0, 10).join(), part = new Uint8Array(r[1].body).join();
                return r[1].status === 206 && part === head ? row("PASS", "range request", "206, right bytes")
                    : row("FAIL", "range request", "HTTP " + r[1].status, head, part);
            }),
            Promise.all([get(originBase + DIR + "html.html"), get(page), get(originBase + DIR + "content.json"), get(json)])
                .then(function (r) {
                    var t = r.map(function (x) { return (x.headers.get("content-type") || "").toLowerCase().replace(/\s/g, ""); });
                    return t[0] === t[1] && t[2] === t[3] ? row("PASS", "content types are kept", t[1] + ", " + t[3])
                        : row("FAIL", "content types are kept", "", t[0] + " " + t[2], t[1] + " " + t[3]);
                }),
            get(page).then(function (r) {
                var lang = r.headers.get("content-language");
                return lang && new RegExp("<html[^>]* lang=\"" + lang + "\"").test(r.text)
                    ? row("PASS", "language of the page", "header and lang attribute are " + lang)
                    : row("FAIL", "language of the page", "Content-Language is " + lang + ", the lang attribute differs");
            })
        ]);
    }

    function failed(e) {
        return [row("FAIL", "run", e.message)];
    }

    /* parse turns HTML text into a document. Options: originBase, servedHost, rules, extra (more checks, returns rows).
     * onGroup gets every {title, file, rows} as soon as it is done. */
    function runAll(served, parse, onGroup, options) {
        options = options || {};
        function group(title, file, promise) {
            return promise.catch(failed).then(function (rows) {
                var g = { title: title, file: file, rows: rows, summary: summarize(rows) };
                onGroup(g);
                return g;
            });
        }
        return preflight(served).then(function (state) {
            var all = [group("Project state: site " + state.site + ", Pinch version " + state.pinchVersion + ", "
                             + state.hostname, null, Promise.resolve(state.rows))];
            HTML_FILES.forEach(function (entry) {
                all.push(group(entry.title, entry.file, testHtml(entry, served, state, parse, options)));
            });
            all.push(group("Files: JSON, XML, plain text, image", null, testFiles(served, state, parse, options)));
            all.push(group("HTTP", null, httpChecks(served, options)));
            if (options.extra) {
                all.push(group("HTTP, command line only", null, options.extra()));
            }
            return Promise.all(all);
        });
    }

    function summarize(rows) {
        var c = { PASS: 0, WARN: 0, BLOCKED: 0, FAIL: 0 };
        rows.forEach(function (r) { c[r.status]++; });
        c.status = c.FAIL ? "FAIL" : c.BLOCKED ? "BLOCKED" : c.WARN ? "WARN" : "PASS";
        return c;
    }

    root.slGdnTests = { ORIGIN: ORIGIN, DIR: DIR, runAll: runAll, row: row, summarize: summarize };
}(typeof module !== "undefined" && module.exports ? module.exports : window));
