#!/bin/sh
# Fetch and simplify neighborhood boundaries. Run by hand; the output is committed.
set -eu
cd "$(dirname "$0")/.."
raw=cache/geo; out=site/public/geo; mkdir -p "$raw" "$out"
get() { curl -fsSL -A is-it-fixed -o "$raw/$1.json" "$2"; }
get nyc 'https://data.cityofnewyork.us/resource/9nt8-h7nd.geojson?$limit=1000'
get chi 'https://data.cityofchicago.org/resource/igwz-8jzy.geojson?$limit=1000'
get sf 'https://data.sf.gov/resource/j2bu-swwd.geojson?$limit=1000'
get la 'https://services5.arcgis.com/7nsPwEMP38bSkCjy/arcgis/rest/services/Neighborhood_Council_Boundaries_(2018)/FeatureServer/0/query?where=1%3D1&outFields=FID,Name&outSR=4326&f=geojson'
title='name.toLowerCase().replace(/(^|[ -])[a-z]/g, function(c) { return c.toUpperCase() })'
shape() { # city, detail in meters, id expression, name expression
  npx -y mapshaper@0.8.25 "$raw/$1.json" -clean -filter-islands min-area=40000m2 -simplify interval="$2" keep-shapes \
    -each "var i = String($3), n = $4; id = i; name = n" -filter-fields id,name \
    -o "$out/$1.geojson" format=geojson precision=0.00001 force
}
shape nyc 20 nta2020 ntaname
shape chi 20 area_numbe "(function(name) { return $title })(community)"
shape sf 10 nhood nhood
shape la 10 FID Name
