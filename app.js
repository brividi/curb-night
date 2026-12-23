(function () {
  "use strict";

  var DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  var DAY_NUM = { monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5 };
  var D = window.TRASH_DATA;

  var HOT = "#e8590c";
  var COLD = "#9a968c";

  // Towns with real zone maps. days(props) returns the pickup weekdays (1-5) for a zone.
  var ZONED = [
    {
      key: "waltham", name: "Waltham", data: D.waltham,
      days: function (p) {
        if (!p.ZONE || /PRIVATE|RECYCLING/i.test(p.ZONE)) return [];
        var n = DAY_NUM[(p.DAY || "").trim().toLowerCase()];
        return n ? [n] : [];
      },
      label: function (p) { return titleCase(p.ZONE) + " zone"; },
      link: "https://walthamgis.maps.arcgis.com/apps/View/index.html?appid=dfae686b83d5473f902dd3099985121c"
    },
    {
      key: "newton", name: "Newton", data: D.newton,
      days: function (p) { var n = DAY_NUM[(p.Day || "").toLowerCase()]; return n ? [n] : []; },
      label: function () { return "Route"; },
      link: "https://www.newtonma.gov/government/public-works/sustainable-materials-management"
    },
    {
      key: "boston", name: "Boston", data: D.boston,
      days: function (p) {
        var code = (p.trashday || "").toUpperCase();
        var out = [], m, re = /TH|M|T|W|F/g;
        while ((m = re.exec(code))) out.push({ M: 1, T: 2, W: 3, TH: 4, F: 5 }[m[0]]);
        return out;
      },
      label: function (p) { return "Public Works district " + p.pwddist; },
      link: "https://www.boston.gov/trash-day-schedule"
    }
  ];

  // Towns with no zone map we can use.
  var MASS_LINKS = "https://www.mass.gov/lists/massachusetts-city-town-recycling-links";
  var OTHER = {
    WATERTOWN: { note: "Varies by street. City map has your day.", link: "https://watertown-ma.gov/738/Trash-and-Recycling" },
    ARLINGTON: { note: "New routes since July 2025. Town calendar has your day.", link: "https://www.arlingtonma.gov/departments/public-works/recycling-trash-composting/automated-curbside-collection-program" },
    BELMONT: { note: "Varies by street. Town lookup has your day.", link: "https://www.belmont-ma.gov/Trash" },
    CAMBRIDGE: { note: "Varies by street. City lookup has your day.", link: "https://www.cambridgema.gov/recycle" },
    SOMERVILLE: { note: "Varies by street. City lookup has your day.", link: "https://www.somervillema.gov/trash" },
    WELLESLEY: { note: "No town curbside pickup. Residents use the RDF drop-off.", none: true },
    NEEDHAM: { note: "No town curbside pickup. Residents use the transfer station.", none: true }
  };

  // ---------- map ----------
  var map = L.map("map", { preferCanvas: true, zoomControl: true }).setView([42.376, -71.236], 12);
  var ESRI = "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/";
  L.tileLayer(ESRI + "World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}", {
    maxZoom: 16, attribution: "Tiles &copy; Esri, HERE, Garmin, &copy; OpenStreetMap contributors"
  }).addTo(map);
  map.createPane("streetLabels");
  map.getPane("streetLabels").style.zIndex = 450;
  map.getPane("streetLabels").style.pointerEvents = "none";
  L.tileLayer(ESRI + "World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}", {
    maxZoom: 16, pane: "streetLabels"
  }).addTo(map);

  // Home value layers sit under the zone outlines. Taps go to the zones, which add the home value to their popup.
  map.createPane("wealth").style.zIndex = 390;
  map.getPane("wealth").style.pointerEvents = "none";
  var wealthRenderer = L.canvas({ pane: "wealth" });
  var coldWealth = null, hotWealth = L.layerGroup().addTo(map), betPins = L.layerGroup().addTo(map);
  var lastTap = null;
  map.on("preclick", function (e) { lastTap = e.latlng; });
  function wealthLine() {
    var a = state.wealth !== "off" && lastTap && Wealth.at(lastTap.lat, lastTap.lng);
    if (state.wealth === "off") return "";
    if (!a) return "<br>No home value data here (mostly rentals or no homes)";
    return "<br>Typical home here: <b>" + Wealth.money(a.home) + "</b>" +
      (a.income ? "<br>Typical household income: " + (a.income >= 250000 ? "$250k+" : "$" + Math.round(a.income / 1000) + "k") : "");
  }

  var townLayers = {};

  L.geoJSON(D.towns, {
    style: function (f) {
      var t = f.properties.TOWN;
      var zoned = ZONED.some(function (z) { return z.name.toUpperCase() === t; }) || t === "CONCORD";
      return {
        color: t === "WALTHAM" ? "#1d1d1b" : "#7d796f",
        weight: t === "WALTHAM" ? 2.5 : 1.2,
        dashArray: t === "WALTHAM" ? null : "4 4",
        fillColor: OTHER[t] && OTHER[t].none ? "#cfc9bd" : "#bdb8ad",
        fillOpacity: zoned ? 0 : 0.18,
        interactive: !zoned
      };
    },
    onEachFeature: function (f, layer) {
      var t = f.properties.TOWN;
      townLayers[t] = layer;
      var o = OTHER[t];
      layer.bindPopup(function () { return "<b>" + titleCase(t) + "</b><br>" +
        (o ? o.note : "No zone map published.") +
        (o && o.none ? "" : '<br><a href="' + ((o && o.link) || MASS_LINKS) + '" target="_blank" rel="noopener">Find the schedule</a>') + wealthLine(); });
    }
  }).addTo(map);

  ZONED.forEach(function (z) {
    z.layer = L.geoJSON(z.data, {
      filter: function (f) { return f.geometry && z.days(f.properties).length > 0; },
      onEachFeature: function (f, layer) {
        var days = z.days(f.properties);
        layer._days = days;
        var dayTxt = days.map(function (n) { return DAY_NAMES[n]; }).join(" & ");
        var eve = days.map(function (n) { return DAY_NAMES[n - 1]; }).join(" & ");
        layer.bindPopup(function () { return "<b>" + z.name + "</b> · " + z.label(f.properties) +
          "<br>Trash day: <b>" + dayTxt + "</b><br>Stuff goes out: " + eve + " night" + wealthLine(); });
      }
    }).addTo(map);
  });

  var concordLayer = L.layerGroup().addTo(map);
  var concordPts = D.concord.map(function (p) {
    var m = L.circleMarker([p[1], p[0]], { radius: 2.5, weight: 0, fillOpacity: 0.8 });
    m._day = p[2];
    m.bindPopup(function () { return "<b>Concord</b> · parcel<br>Trash day: <b>" + DAY_NAMES[p[2]] +
      "</b><br>Stuff goes out: " + DAY_NAMES[p[2] - 1] + " night" + wealthLine(); });
    concordLayer.addLayer(m);
    return m;
  });

  var legend = L.control({ position: "bottomleft" });
  legend.onAdd = function () {
    return (legend.div = L.DomUtil.create("div", "legend"));
  };
  legend.addTo(map);
  function renderLegend() {
    var on = state.wealth !== "off";
    var ramp = function (colors) { return '<span class="ramp">' + colors.map(function (c) { return '<i style="background:' + c + '"></i>'; }).join("") + "</span>"; };
    legend.div.innerHTML = on
      ? "<div>Typical home value</div><div>" + ramp(Wealth.HOT) + " Trash out</div><div>" + ramp(Wealth.COLD) + " Other day</div>" +
        '<div class="ends"><span>under $650k</span><span>$1.3M+</span></div>'
      : '<div><i style="background:' + HOT + '"></i>Trash out</div>' +
        '<div><i style="background:#e4e1da;border:1px solid ' + COLD + '"></i>Other day</div>' +
        '<div><i style="background:#bdb8ad;opacity:.6"></i>No zone map</div>';
  }

  // ---------- state ----------
  var state = readHash() || { night: new Date().getDay(), mode: "eve" };
  state.wealth = "off";   // "off", or the lowest typical home value to show (0 = all)

  // Draws home values and returns tonight's zones, wealthiest first.
  function renderWealth(target) {
    if (coldWealth) { coldWealth.remove(); coldWealth = null; }
    hotWealth.clearLayers(); betPins.clearLayers();
    if (state.wealth === "off") return [];
    var min = state.wealth, bets = [];
    coldWealth = L.layerGroup(Wealth.areas().filter(function (a) { return a.home >= min; }).map(function (a) {
      return L.polygon(Wealth.toLatLngs(a.geo), { renderer: wealthRenderer, interactive: false, stroke: false,
        fillColor: Wealth.COLD[Wealth.bin(a.home)], fillOpacity: 0.42 });
    })).addTo(map);
    if (target === null) return [];

    ZONED.forEach(function (z) {
      z.layer.eachLayer(function (l) {
        if (l._days.indexOf(target) === -1) return;
        var size = 0, sum = 0, pass = 0, biggest = null;
        Wealth.piecesOf(l).forEach(function (p) {
          size += p.size; sum += p.size * p.a.home;
          if (p.a.home < min) return;
          pass += p.size;
          if (!biggest || p.size > biggest.size) biggest = p;
          hotWealth.addLayer(L.polygon(Wealth.toLatLngs(p.geo), { renderer: wealthRenderer, interactive: false, stroke: false,
            fillColor: Wealth.HOT[Wealth.bin(p.a.home)], fillOpacity: 0.85 }));
        });
        // Most of the zone has to qualify, and it has to be worth the drive (4.4e-5 square degrees is about 0.4 sq km).
        if (biggest && size > 4.4e-5 && pass / size >= 0.5) bets.push({ name: z.name, home: sum / size, bounds: l.getBounds(), pin: pinSpot(biggest.geo) });
      });
    });
    var n = 0, sum = 0, pass = 0, bounds = L.latLngBounds([]);
    concordPts.forEach(function (m) {
      if (m._day !== target || !m._area) return;
      n++; sum += m._area.home; if (m._area.home >= min) pass++;
      bounds.extend(m.getLatLng());
    });
    if (n && pass / n >= 0.5) bets.push({ name: "Concord", home: sum / n, bounds: bounds, pin: bounds.getCenter() });

    bets.sort(function (a, b) { return b.home - a.home; });
    var top = bets.slice(0, 5);
    top.forEach(function (b, i) { b.tag = String(i + 1); });
    // Always include the best zone at home, even when pricier towns fill the list.
    var home = bets.filter(function (b) { return b.name === "Waltham"; })[0];
    if (home && top.indexOf(home) === -1) { home.tag = "W"; top.push(home); }
    top.forEach(function (b) {
      betPins.addLayer(L.marker(b.pin, { interactive: false, keyboard: false, icon: L.divIcon({ className: "bet-pin", html: b.tag, iconSize: [24, 24] }) }));
    });
    return top;
  }
  function pinSpot(mp) {
    var ring = mp.map(function (p) { return p[0]; }).sort(function (a, b) { return b.length - a.length; })[0];
    var x = 0, y = 0, s = 0;
    for (var i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      // Offset from the first point: raw degrees lose precision here.
      var ax = ring[j][0] - ring[0][0], ay = ring[j][1] - ring[0][1], bx = ring[i][0] - ring[0][0], by = ring[i][1] - ring[0][1];
      var c = ax * by - bx * ay; s += c; x += (ax + bx) * c; y += (ay + by) * c;
    }
    return s ? [ring[0][1] + y / (3 * s), ring[0][0] + x / (3 * s)] : [ring[0][1], ring[0][0]];
  }


  function targetDay() {
    var d = state.mode === "eve" ? state.night + 1 : state.night;
    return d >= 1 && d <= 5 ? d : null;
  }

  function render() {
    var target = targetDay();

    document.querySelectorAll(".days button").forEach(function (b) {
      var d = +b.dataset.d;
      b.setAttribute("aria-checked", d === state.night ? "true" : "false");
      b.classList.toggle("today", d === new Date().getDay());
    });
    document.querySelectorAll(".mode button").forEach(function (b) {
      b.setAttribute("aria-checked", b.dataset.m === state.mode ? "true" : "false");
    });

    var wealthOn = state.wealth !== "off";
    document.querySelectorAll(".wealth button").forEach(function (b) {
      b.setAttribute("aria-checked", b.dataset.w === String(state.wealth) ? "true" : "false");
    });
    renderLegend();
    var bets = renderWealth(target);

    var results = [];
    ZONED.forEach(function (z) {
      var hit = 0, total = 0, bounds = L.latLngBounds([]);
      z.layer.eachLayer(function (l) {
        var on = target !== null && l._days.indexOf(target) !== -1;
        total++;
        if (on) { hit++; bounds.extend(l.getBounds()); }
        l.setStyle(on
          ? { color: "#b8440a", weight: wealthOn ? 2 : 1.2, fillColor: HOT, fillOpacity: wealthOn ? 0 : 0.55 }
          : { color: COLD, weight: 0.8, fillColor: "#e4e1da", fillOpacity: wealthOn ? 0 : 0.35 });
        if (on) l.bringToFront();
      });
      results.push({ name: z.name, hit: hit, total: total, unit: z.key === "boston" ? "districts" : "zones", bounds: bounds, link: z.link });
    });

    var cHit = 0, cBounds = L.latLngBounds([]);
    concordPts.forEach(function (m) {
      var on = m._day === target;
      if (on) { cHit++; cBounds.extend(m.getLatLng()); }
      var a = wealthOn && m._area;
      var hidden = wealthOn && (!a || a.home < state.wealth);
      m.setStyle({ fillColor: on ? (a ? Wealth.HOT[Wealth.bin(a.home)] : HOT) : COLD, radius: on ? 3 : 2,
        fillOpacity: hidden ? 0 : on ? 0.9 : wealthOn ? 0 : 0.35 });
    });
    results.push({ name: "Concord", hit: cHit, total: concordPts.length, unit: "homes", bounds: cBounds,
      link: "https://concordma.gov/482/Solid-Waste-Disposal" });

    // Waltham first, then towns with hits.
    results.sort(function (a, b) {
      if (a.name === "Waltham") return -1;
      if (b.name === "Waltham") return 1;
      return (b.hit > 0) - (a.hit > 0) || b.hit / b.total - a.hit / a.total;
    });

    var nightName = DAY_NAMES[state.night];
    var summary = document.getElementById("summary");
    if (target === null) {
      summary.innerHTML = '<div class="big">' + nightName + (state.mode === "eve" ? " night" : " morning") + "</div>" +
        '<div class="none">No curbside pickup ' + (state.mode === "eve" ? "the next day" : "today") +
        ". Weekday pickups only: try Sunday to Thursday nights.</div>";
    } else {
      var towns = results.filter(function (r) { return r.hit; }).length;
      summary.innerHTML = '<div class="big">' + nightName + (state.mode === "eve" ? " night" : " morning") + "</div>" +
        '<div class="hint">Highlighting <b>' + DAY_NAMES[target] + "</b> trash zones in " + towns + " town" + (towns === 1 ? "" : "s") +
        (state.mode === "eve" ? ". Stuff goes to the curb tonight." : ". Go early, before the trucks.") + "</div>";
    }

    var html = "";
    if (wealthOn && target !== null) {
      html += "<h2>Best bets " + (state.mode === "eve" ? "that night" : "that morning") + "</h2>";
      html += bets.length ? bets.map(function (b, i) {
        return '<div class="town on bet" data-bet="' + i + '"><div class="row"><span class="name"><span class="bet-pin">' + b.tag + "</span> " + b.name + (b.tag === "W" ? "'s best" : "") +
          '</span><span class="tag">homes ~' + Wealth.money(b.home) + "</span></div></div>";
      }).join("") : '<div class="none">No trash zones that night are mostly in this price range. Try a lower one.</div>';
    }
    html += "<h2>Towns with zone maps</h2>";

    results.forEach(function (r, i) {
      var tag = r.hit
        ? (r.unit === "homes" ? Math.round(100 * r.hit / r.total) + "% of homes" : r.hit + " of " + r.total + " " + r.unit)
        : "none";
      html += '<div class="town' + (r.hit ? " on" : "") + '" data-i="' + i + '"><div class="row"><span class="name">' + r.name +
        '</span><span class="tag">' + tag + '</span></div>' +
        '<div class="detail"><a href="' + r.link + '" target="_blank" rel="noopener">Official schedule</a></div></div>';
    });
    html += "<h2>Nearby, no zone map</h2>";
    Object.keys(OTHER).forEach(function (t) {
      var o = OTHER[t];
      html += '<div class="town" data-town="' + t + '"><div class="row"><span class="name">' + titleCase(t) + '</span></div>' +
        '<div class="detail">' + o.note + (o.none ? "" : ' <a href="' + o.link + '" target="_blank" rel="noopener">Lookup</a>') + "</div></div>";
    });
    html += '<div class="town" data-town="LEXINGTON"><div class="row"><span class="name">Lexington, Lincoln, Weston and others</span></div>' +
      '<div class="detail"><a href="' + MASS_LINKS + '" target="_blank" rel="noopener">State list of town trash pages</a></div></div>';
    var list = document.getElementById("list");
    list.innerHTML = html;
    list.querySelectorAll(".town").forEach(function (el) {
      el.addEventListener("click", function (e) {
        if (e.target.tagName === "A") return;
        var r = el.dataset.bet ? bets[el.dataset.bet] : results[el.dataset.i];
        if (r && r.bounds.isValid()) map.fitBounds(r.bounds, { padding: [30, 30] });
        else if (el.dataset.town && townLayers[el.dataset.town]) map.fitBounds(townLayers[el.dataset.town].getBounds(), { padding: [30, 30] });
        if (window.innerWidth <= 760) document.getElementById("map").scrollIntoView({ behavior: "smooth", block: "center" });
      });
    });

  }

  // Saved only when you tap, so a plain open always starts on tonight.
  function saveHash() {
    history.replaceState(null, "", "#" + ["sun", "mon", "tue", "wed", "thu", "fri", "sat"][state.night] + "-" + state.mode);
  }

  function readHash() {
    var m = /^#(sun|mon|tue|wed|thu|fri|sat)-(eve|morn)$/.exec(location.hash);
    if (!m) return null;
    return { night: ["sun", "mon", "tue", "wed", "thu", "fri", "sat"].indexOf(m[1]), mode: m[2] };
  }

  function titleCase(s) {
    return String(s).toLowerCase().replace(/\b\w/g, function (c) { return c.toUpperCase(); });
  }

  document.querySelectorAll(".days button").forEach(function (b) {
    b.addEventListener("click", function () { state.night = +b.dataset.d; render(); saveHash(); });
  });
  document.querySelectorAll(".mode button").forEach(function (b) {
    b.addEventListener("click", function () { state.mode = b.dataset.m; render(); saveHash(); });
  });

  // ---------- home values ----------
  function setWealth(w) {
    if (w === "off") { state.wealth = w; render(); return Promise.resolve(); }
    var bar = document.querySelector(".wealth");
    bar.classList.add("busy");
    return Wealth.load().then(function () {
      concordPts.forEach(function (m) { if (m._area === undefined) { var p = m.getLatLng(); m._area = Wealth.at(p.lat, p.lng); } });
      state.wealth = +w;
      render();
    }).catch(function () {
      alert("Couldn't load the home value data. Check your connection and try again.");
    }).then(function () { bar.classList.remove("busy"); });
  }
  document.querySelectorAll(".wealth button").forEach(function (b) {
    b.addEventListener("click", function () {
      map.closePopup();
      setWealth(b.dataset.w);
      try { localStorage.setItem("curb-night-wealth", b.dataset.w); } catch (e) {}
    });
  });

  // ---------- where am I ----------

  var me = null, meRing = null;
  var locate = L.control({ position: "topright" });
  locate.onAdd = function () {
    var b = L.DomUtil.create("button", "locate");
    b.type = "button";
    b.textContent = "Find me";
    L.DomEvent.disableClickPropagation(b);
    b.addEventListener("click", function () {
      b.textContent = "Finding…";
      map.locate({ setView: true, maxZoom: 15, enableHighAccuracy: true, timeout: 15000 });
    });
    locate.button = b;
    return b;
  };
  locate.addTo(map);
  map.on("locationfound", function (e) {
    locate.button.textContent = "Find me";
    if (me) { me.remove(); meRing.remove(); }
    meRing = L.circle(e.latlng, { radius: e.accuracy, color: "#1c6dd0", weight: 1, fillOpacity: 0.1, interactive: false }).addTo(map);
    me = L.circleMarker(e.latlng, { radius: 8, color: "#fff", weight: 3, fillColor: "#1c6dd0", fillOpacity: 1, interactive: false }).addTo(map);
  });
  map.on("locationerror", function (e) {
    locate.button.textContent = "Find me";
    alert(e.code === 1
      ? "Location is turned off for this site. On iPhone: Settings > Privacy & Security > Location Services > Safari Websites."
      : "Couldn't get your location. Try again outside or with a better signal.");
  });

  // Phones keep the page open in the background: jump to tonight when the date has changed.
  var openedOn = new Date().toDateString();
  document.addEventListener("visibilitychange", function () {
    var today = new Date().toDateString();
    if (document.hidden || today === openedOn) return;
    openedOn = today;
    state.night = new Date().getDay();
    render();
    history.replaceState(null, "", location.pathname);
  });

  render();
  var saved = null;
  try { saved = localStorage.getItem("curb-night-wealth"); } catch (e) {}
  if (saved && saved !== "off" && document.querySelector('.wealth button[data-w="' + saved + '"]')) setWealth(saved);
})();
