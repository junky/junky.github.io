#!/bin/sh
# Creates the GDN rules that gdn-tests/rules.html, content.xml and content.txt need, on one localized host only.
#
#   export GDN_PROJECT_ID=...
#   scripts/setup-gdn-rules.sh             print the requests, change nothing
#   scripts/setup-gdn-rules.sh --apply     create the rules and publish the project configuration
#
# Run --apply once: a second run creates duplicates. Then set RULES_INSTALLED to true in gdn-tests/runner.js.
set -e
PROJECT=${GDN_PROJECT_ID:?set it to the project of this site}
HOST=uk-b4c98df3d-ss0006.getsmartling.com
COMMENT="GDN proxy tests: junky.github.io/gdn-tests.html"
DRY=--dry-run
[ "$1" = "--apply" ] && DRY=

rule() {
    gdn-cli rules create -p "$PROJECT" --domain "$HOST" --comment "$COMMENT" --enabled $DRY "$@"
}

rewrite() {
    gdn-cli rewrites create -p "$PROJECT" --domain "$HOST" --comment "$COMMENT" --enabled \
        --condition "uri:/gdn-tests/rules.html" $DRY "$@"
}

rule --type cut_css --text "p.gdn-test-cut"
rule --type notranslate_css --text "p.gdn-test-notranslate"
rule --type include_attribute --text "gdn-test-attr"
rule --type variant_css --text "p.gdn-test-variant" --param "gdn-test"
rule --type include_xml_url --text "/gdn-tests/content.xml"
rule --type mime_types --text "text/plain"
rewrite --type PRE_REPLACE_REQUEST_BEFORE_PINCH --search "gdn-test-pre-source" --replace "Swaps"
rewrite --type REPLACE_REQUEST_AFTER_TRANSLATION --search "gdn-test-post-source" --replace "gdn-test-post-result"
rewrite --type REPLACE_REQUEST_AFTER_TRANSLATION --regex --search "gdn-test-regex-([0-9]+)" --replace 'gdn-test-\1-regex'

[ -n "$DRY" ] || gdn-cli config reload -p "$PROJECT"
