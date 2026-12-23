// Home value layer: loads wealth.js on first use and cuts it to the trash zones.
(function () {
  "use strict";
  var STEPS = [650000, 800000, 1000000, 1300000];
  var HOT = ["#fdd0a2", "#fdae6b", "#f47a26", "#cc4602", "#7a2503"];
  var COLD = ["#eceae5", "#dad7cf", "#c2beb3", "#a39e92", "#807b70"];

  function bin(v) { var i = 0; while (i < STEPS.length && v >= STEPS[i]) i++; return i; }
  function money(v) {
    if (v >= 2000000) return "$2M+";
    return v >= 995000 ? "$" + (v / 1e6).toFixed(1).replace(".0", "") + "M" : "$" + Math.round(v / 1000) + "k";
  }
  function boxOf(mp) {
    var b = [999, 999, -999, -999];
    mp.forEach(function (p) { p[0].forEach(function (c) {
      b[0] = Math.min(b[0], c[0]); b[1] = Math.min(b[1], c[1]); b[2] = Math.max(b[2], c[0]); b[3] = Math.max(b[3], c[1]);
    }); });
    return b;
  }
  function overlaps(a, b) { return a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1]; }
  function ringArea(r) {
    var s = 0;
    for (var i = 0, j = r.length - 1; i < r.length; j = i++) s += r[j][0] * r[i][1] - r[i][0] * r[j][1];
    return Math.abs(s / 2);
  }
  function area(mp) {
    return mp.reduce(function (t, p) { return t + p.reduce(function (s, r, i) { return s + (i ? -1 : 1) * ringArea(r); }, 0); }, 0);
  }
  function inMulti(x, y, mp) {
    return mp.some(function (p) {
      var inside = false;   // even-odd across all rings, so holes count as outside
      p.forEach(function (r) {
        for (var i = 0, j = r.length - 1; i < r.length; j = i++) {
          if ((r[i][1] > y) !== (r[j][1] > y) && x < (r[j][0] - r[i][0]) * (y - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) inside = !inside;
        }
      });
      return inside;
    });
  }
  function toLatLngs(mp) {
    return mp.map(function (p) { return p.map(function (r) { return r.map(function (c) { return [c[1], c[0]]; }); }); });
  }

  var areas = null, loading = null;
  function script(src) {
    return new Promise(function (ok, fail) {
      var s = document.createElement("script");
      s.src = src; s.onload = ok; s.onerror = function () { s.remove(); fail(new Error("Could not load " + src)); };
      document.head.appendChild(s);
    });
  }
  function load() {
    if (!loading) {
      loading = Promise.all([script("vendor/polygon-clipping.js"), script("wealth.js?v=1")]).then(function () {
        areas = window.WEALTH_DATA.map(function (a) { return { home: a[1], income: a[2], geo: a[3], box: boxOf(a[3]) }; });
      }).catch(function (e) { loading = null; throw e; });
    }
    return loading;
  }
  function at(lat, lng) {
    if (!areas) return null;
    for (var i = 0; i < areas.length; i++) {
      var b = areas[i].box;
      if (lng >= b[0] && lng <= b[2] && lat >= b[1] && lat <= b[3] && inMulti(lng, lat, areas[i].geo)) return areas[i];
    }
    return null;
  }
  // Cut one trash zone into its neighborhoods. Cached on the zone's layer.
  function piecesOf(layer) {
    if (layer._pieces) return layer._pieces;
    var g = layer.feature.geometry, zone = g.type === "Polygon" ? [g.coordinates] : g.coordinates, box = boxOf(zone), out = [];
    areas.forEach(function (a) {
      if (!overlaps(box, a.box)) return;
      var cut;
      try { cut = window.polygonClipping.intersection(zone, a.geo); } catch (e) { return; }
      if (cut.length) out.push({ a: a, geo: cut, size: area(cut) });
    });
    return (layer._pieces = out);
  }

  window.Wealth = {
    HOT: HOT, COLD: COLD, STEPS: STEPS, bin: bin, money: money, load: load, at: at,
    piecesOf: piecesOf, toLatLngs: toLatLngs, boxOf: boxOf,
    areas: function () { return areas; }
  };
})();
