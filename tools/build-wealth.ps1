# Rebuilds wealth.js: typical home value and household income by Census block group.
# Sources: Census ACS 5-year via censusreporter.org, shapes from Census TIGERweb.
$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"
[Net.ServicePointManager]::SecurityProtocol = "Tls12"
$root = Split-Path $PSScriptRoot
$inv = [Globalization.CultureInfo]::InvariantCulture
$counties = "017", "021", "025"   # Middlesex, Norfolk, Suffolk

# Download everything at once, only for the area the map covers.
$tmp = Join-Path ([IO.Path]::GetTempPath()) "curb-night-wealth"
New-Item -ItemType Directory -Force $tmp | Out-Null
$box = "geometry=-71.51,42.20,-70.90,42.56&geometryType=esriGeometryEnvelope&inSR=4326&spatialRel=esriSpatialRelIntersects"
$dl = @("--parallel", "--fail", "--silent", "--show-error", "--compressed", "--max-time", "50")
foreach ($c in $counties) {
  foreach ($lvl in "140", "150") { $dl += "https://api.censusreporter.org/1.0/data/show/latest?table_ids=B25077,B19013&geo_ids=$lvl%7C05000US25$c", "-o", "$tmp\acs-$lvl-$c.json" }
  foreach ($off in 0, 500, 1000) { $dl += "https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/tigerWMS_ACS2024/MapServer/10/query?where=STATE%3D%2725%27+AND+COUNTY%3D%27$c%27&$box&outFields=GEOID,INTPTLAT,INTPTLON,AREALAND&outSR=4326&geometryPrecision=5&maxAllowableOffset=0.00008&resultOffset=$off&resultRecordCount=500&orderByFields=GEOID&f=geojson", "-o", "$tmp\bg-$c-$off.json" }
}
& curl.exe @dl
if ($LASTEXITCODE) { throw "download failed ($LASTEXITCODE)" }

$vals = @{}; $release = ""
foreach ($c in $counties) { foreach ($lvl in "140", "150") {
  $r = [IO.File]::ReadAllText("$tmp\acs-$lvl-$c.json") | ConvertFrom-Json
  $release = $r.release.name
  foreach ($p in $r.data.PSObject.Properties) {
    $vals[$p.Name.Split("S")[-1]] = @{
      home = $p.Value.B25077.estimate.B25077001; homeErr = $p.Value.B25077.error.B25077001
      inc = $p.Value.B19013.estimate.B19013001; incErr = $p.Value.B19013.error.B19013001 }
  }
} }
# Small areas have noisy estimates: use the wider census tract when the margin is over 35%.
function Get-Best($id, $k) {
  $b = $vals[$id]; $t = $vals[$id.Substring(0, 11)]
  if ($b -and $b[$k] -and $b["${k}Err"] -and $b["${k}Err"] / $b[$k] -le 0.35) { return $b[$k] }
  if ($t -and $t[$k]) { return $t[$k] }
  if ($b -and $b[$k]) { return $b[$k] }
  return $null
}
function Test-InRing($x, $y, $ring) {
  $in = $false; $j = $ring.Count - 1
  for ($i = 0; $i -lt $ring.Count; $i++) {
    $a = $ring[$i]; $b = $ring[$j]
    if ((($a[1] -gt $y) -ne ($b[1] -gt $y)) -and ($x -lt ($b[0] - $a[0]) * ($y - $a[1]) / ($b[1] - $a[1]) + $a[0])) { $in = -not $in }
    $j = $i
  }
  return $in
}
$towns = New-Object Collections.ArrayList
foreach ($f in (Get-Content "$root\\data\\towns.geojson" -Raw | ConvertFrom-Json).features) {
  # Assign inside the branches: PowerShell flattens nested arrays that pass through a pipeline.
  if ($f.geometry.type -eq "Polygon") { $rings = @(, $f.geometry.coordinates[0]) }
  else { $rings = New-Object Collections.ArrayList; foreach ($p in $f.geometry.coordinates) { [void]$rings.Add($p[0]) } }
  foreach ($ring in $rings) {
    $x0 = $y0 = 999.0; $x1 = $y1 = -999.0
    foreach ($pt in $ring) { $x0 = [Math]::Min($x0, $pt[0]); $x1 = [Math]::Max($x1, $pt[0]); $y0 = [Math]::Min($y0, $pt[1]); $y1 = [Math]::Max($y1, $pt[1]) }
    [void]$towns.Add([pscustomobject]@{ name = $f.properties.TOWN; ring = $ring; x0 = $x0; x1 = $x1; y0 = $y0; y1 = $y1 })
  }
}
$out = New-Object Collections.Generic.List[string]; $noData = 0
foreach ($c in $counties) {
  foreach ($off in 0, 500, 1000) {
    $raw = [IO.File]::ReadAllText("$tmp\bg-$c-$off.json")
    $fs = ($raw | ConvertFrom-Json).features
    # Keep the shapes as the original text.
    $shapes = @{}
    foreach ($part in ($raw -split '"type":"Feature",' | Select-Object -Skip 1)) {
      $id = [regex]::Match($part, '"GEOID":"(\d+)"').Groups[1].Value
      $m = [regex]::Match($part, '"type":"(Polygon|MultiPolygon)","coordinates":([\[\]\d.,\-\s]+)')
      if ($id -and $m.Success) { $g = $m.Groups[2].Value.TrimEnd(",", " "); $shapes[$id] = if ($m.Groups[1].Value -eq "Polygon") { "[$g]" } else { $g } }
    }
    foreach ($f in $fs) {
      if (-not $f.geometry -or [double]$f.properties.AREALAND -eq 0) { continue }
      $x = [double]::Parse($f.properties.INTPTLON, $inv); $y = [double]::Parse($f.properties.INTPTLAT, $inv)
      $town = $towns | Where-Object { $x -ge $_.x0 -and $x -le $_.x1 -and $y -ge $_.y0 -and $y -le $_.y1 -and (Test-InRing $x $y $_.ring) } | Select-Object -First 1
      if (-not $town) { continue }
      $h = Get-Best $f.properties.GEOID "home"; $n = Get-Best $f.properties.GEOID "inc"
      if (-not $h) { $noData++; continue }
      $geo = $shapes[$f.properties.GEOID]
      if (-not $geo) { throw "no shape for $($f.properties.GEOID)" }
      $out.Add("[`"$($town.name)`",$([int]$h),$(if ($n) { [int]$n } else { 0 }),$geo]")
    }
  }
}
$js = "// Built by tools/build-wealth.ps1. $release. Rows: [town, median home value, median household income (0 = unknown), multipolygon]`nwindow.WEALTH_DATA = [`n" + ($out -join ",`n") + "`n];`n"
[IO.File]::WriteAllText("$root\wealth.js", $js)
"release: $release; areas: $($out.Count); skipped with no home value: $noData; KB: $([int]($js.Length/1kb))"
