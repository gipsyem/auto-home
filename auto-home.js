const CARD_VERSION = "0.2.0";
const DOMAIN_LABELS = {
  light: "Lights", switch: "Switches", input_boolean: "Toggles",
  cover: "Covers", climate: "Climate", sensor: "Sensors",
  binary_sensor: "Binary sensors", fan: "Fans", media_player: "Media",
  lock: "Locks"
};
const ICONS = {
  light: "☼", switch: "⏻", input_boolean: "◉", cover: "▤",
  climate: "⌁", sensor: "◌", binary_sensor: "◉", fan: "✣",
  media_player: "♫", lock: "⌑"
};

class AutoHomeCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({mode: "open"});
    this._areas = [];
    this._entities = [];
    this._lastRegistryFetch = 0;
    this._selectedArea = "all";
    this._loading = true;
    this._error = "";
    this._boundRender = () => this.render();
  }

  setConfig(config) {
    this.config = {title: "Auto Home", show_unassigned: true, ...config};
    this.render();
  }

  set hass(hass) {
    this._hass = hass;
    if (!this._loaded || Date.now() - this._lastRegistryFetch > 60000) {
      this._loaded = true;
      this.loadRegistry();
    } else {
      this.render();
    }
  }

  async loadRegistry() {
    if (!this._hass) return;
    this._loading = true;
    this._error = "";
    this.render();
    try {
      const [areas, devices, entities] = await Promise.all([
        this._hass.callWS({type: "config/area_registry/list"}),
        this._hass.callWS({type: "config/device_registry/list"}),
        this._hass.callWS({type: "config/entity_registry/list"})
      ]);
      const deviceArea = new Map((devices || []).map(d => [d.id, d.area_id || null]));
      this._areas = (areas || []).sort((a,b) => a.name.localeCompare(b.name));
      this._entities = (entities || []).map(e => ({
        ...e, area_id: e.area_id || deviceArea.get(e.device_id) || null
      }));
      this._lastRegistryFetch = Date.now();
    } catch (err) {
      this._error = "Area/entity registry could not be read. Check permissions and Home Assistant version.";
      console.error("Auto Home registry discovery failed", err);
    }
    this._loading = false;
    this.render();
  }

  getEntityState(entityId) {
    return this._hass?.states?.[entityId];
  }

  areaEntities(areaId) {
    return this._entities.filter(e => e.area_id === areaId && this.getEntityState(e.entity_id));
  }

  friendlyName(entity) {
    const state = this.getEntityState(entity.entity_id);
    return state?.attributes?.friendly_name || entity.name || entity.entity_id;
  }

  async toggle(entity) {
    const domain = entity.entity_id.split(".")[0];
    const state = this.getEntityState(entity.entity_id);
    try {
      if (domain === "cover") {
        const service = state?.state === "open" ? "close_cover" : "open_cover";
        await this._hass.callService("cover", service, {entity_id: entity.entity_id});
      } else if (["light","switch","input_boolean"].includes(domain)) {
        const service = state?.state === "on" ? "turn_off" : "turn_on";
        await this._hass.callService(domain, service, {entity_id: entity.entity_id});
      }
    } catch (err) {
      console.error("Auto Home service call failed", err);
    }
  }

  renderEntity(entity) {
    const domain = entity.entity_id.split(".")[0];
    const state = this.getEntityState(entity.entity_id);
    if (!state) return "";
    const controllable = ["light","switch","input_boolean","cover","lock"].includes(domain);
    const active = ["on","open","opening","playing","heat","cool","locked"].includes(state.state);
    const value = state.attributes?.unit_of_measurement ? `${state.state} ${state.attributes.unit_of_measurement}` : state.state;
    let controls = "";
    if (domain === "light" && state.state === "on" && state.attributes?.brightness != null) {
      const brightness = Math.round(state.attributes.brightness / 255 * 100);
      controls = `<div class="quick-control"><span>Brightness</span><input type="range" min="1" max="100" value="${brightness}" data-brightness="${entity.entity_id}" aria-label="Brightness"></div>`;
    } else if (domain === "climate" && state.attributes?.temperature != null) {
      const temp = Number(state.attributes.temperature);
      controls = `<div class="quick-control climate-control"><button data-action="climate-down" data-entity="${entity.entity_id}">−</button><strong>${temp}°</strong><button data-action="climate-up" data-entity="${entity.entity_id}">+</button></div>`;
    }
    return `<div class="entity-wrap"><button class="entity ${active ? "active" : ""} ${controllable ? "clickable" : ""}" data-action="toggle" data-entity="${entity.entity_id}" ${controllable ? "" : "disabled"}><span class="entity-icon">${ICONS[domain] || "•"}</span><span class="entity-copy"><span class="entity-name">${this.escape(this.friendlyName(entity))}</span><span class="entity-state">${this.escape(value)}</span></span><span class="entity-status">${active ? "●" : "○"}</span></button>${controls}</div>`;
  }

  async performAction(entityId, action, value) {
    const domain = entityId.split(".")[0];
    try {
      if (action === "brightness") await this._hass.callService("light", "turn_on", {entity_id: entityId, brightness_pct: Number(value)});
      else if (action === "climate-up" || action === "climate-down") {
        const current = Number(this.getEntityState(entityId)?.attributes?.temperature || 20);
        await this._hass.callService("climate", "set_temperature", {entity_id: entityId, temperature: current + (action === "climate-up" ? 1 : -1)});
      } else if (domain === "lock") {
        const service = this.getEntityState(entityId)?.state === "locked" ? "unlock" : "lock";
        await this._hass.callService("lock", service, {entity_id: entityId});
      } else {
        const entity = this._entities.find(e => e.entity_id === entityId);
        if (entity) await this.toggle(entity);
      }
    } catch (err) { console.error("Auto Home action failed", err); }
  }
  renderArea(area) {
    const entities = this.areaEntities(area.id);
    if (!entities.length) return "";
    const grouped = {};
    entities.forEach(e => {
      const d = e.entity_id.split(".")[0];
      if (!grouped[d]) grouped[d] = [];
      grouped[d].push(e);
    });
    const visibleDomains = Object.keys(grouped).sort((a,b) => {
      const order = ["light","switch","input_boolean","climate","sensor","binary_sensor","cover","fan","media_player","lock"];
      return (order.indexOf(a) < 0 ? 99 : order.indexOf(a)) - (order.indexOf(b) < 0 ? 99 : order.indexOf(b));
    });
    return `<section class="room">
      <div class="room-heading"><span class="room-dot"></span><h2>${this.escape(area.name)}</h2><span class="count">${entities.length} entities</span></div>
      ${visibleDomains.map(domain => `<div class="domain-group">
        <div class="domain-title">${DOMAIN_LABELS[domain] || domain.replaceAll("_"," ")}</div>
        <div class="entity-grid">${grouped[domain].map(e => this.renderEntity(e)).join("")}</div>
      </div>`).join("")}
    </section>`;
  }

  escape(value) {
    return String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  }

  render() {
    if (!this.shadowRoot || !this.config) return;
    const states = Object.values(this._hass?.states || {});
    const online = states.length;
    const rooms = this._areas.map(a => this.renderArea(a)).join("");
    const unassigned = this._entities.filter(e => !e.area_id && this.getEntityState(e.entity_id));
    const unassignedHtml = this.config.show_unassigned && unassigned.length
      ? `<section class="room"><div class="room-heading"><span class="room-dot muted"></span><h2>Unassigned</h2><span class="count">${unassigned.length} entities</span></div><div class="entity-grid">${unassigned.map(e=>this.renderEntity(e)).join("")}</div></section>` : "";
    const now = new Date();
    const time = now.toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"});
    const date = now.toLocaleDateString([], {weekday:"long",day:"numeric",month:"long"});
    this.shadowRoot.innerHTML = `
      <style>
        :host{display:block;color:#f3f5fb;font-family:var(--primary-font-family,Arial,sans-serif)}
        *{box-sizing:border-box}
        .shell{background:linear-gradient(145deg,#111827,#090d16 65%,#111827);border:1px solid #263247;border-radius:24px;padding:clamp(16px,2.2vw,28px);min-height:420px;box-shadow:0 18px 55px #0005}
        .top{display:flex;align-items:center;justify-content:space-between;gap:16px;margin-bottom:24px}
        .brand{display:flex;align-items:center;gap:13px}.logo{width:48px;height:48px;border-radius:15px;background:linear-gradient(135deg,#3979f6,#7357e8);display:grid;place-items:center;font-size:25px;box-shadow:0 8px 24px #416cf655}
        h1{font-size:clamp(22px,3vw,32px);margin:0;font-weight:750;letter-spacing:-.7px}.sub{color:#94a3b8;font-size:12px;margin-top:4px}
        .clock{text-align:right;color:#aab6c9;font-size:12px}.clock strong{display:block;color:#f7f8fc;font-size:clamp(19px,2.5vw,27px);font-weight:650}
        .summary{display:flex;gap:9px;flex-wrap:wrap;margin-bottom:22px}.pill{border:1px solid #28364b;background:#172235;color:#b8c6da;border-radius:999px;padding:8px 12px;font-size:12px}.pill b{color:#fff}
        .rooms{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,340px),1fr));gap:16px}
        .room{background:#141e2d;border:1px solid #26354a;border-radius:18px;padding:16px;min-width:0}
        .room-heading{display:flex;align-items:center;gap:9px;margin-bottom:15px}.room-dot{width:9px;height:9px;border-radius:50%;background:#6c8fff;box-shadow:0 0 12px #6c8fff}.room-dot.muted{background:#667085;box-shadow:none}
        h2{font-size:17px;margin:0;font-weight:650}.count{margin-left:auto;color:#718096;font-size:11px}
        .domain-group+.domain-group{margin-top:14px}.domain-title{text-transform:uppercase;letter-spacing:1.2px;color:#718096;font-size:10px;font-weight:700;margin-bottom:8px}
        .entity-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:8px}
        .entity{font:inherit;text-align:left;display:flex;align-items:center;gap:10px;width:100%;min-height:62px;padding:10px 11px;border-radius:13px;border:1px solid #2a374a;background:#1b293b;color:#e7edf7}
        .entity.clickable{cursor:pointer}.entity.clickable:active{transform:scale(.98)}.entity.active{border-color:#426ac0;background:linear-gradient(135deg,#203a62,#1b2b43)}
        .entity:disabled{opacity:1;cursor:default}.entity-icon{width:34px;height:34px;flex:0 0 34px;border-radius:10px;background:#26374d;display:grid;place-items:center;font-size:19px;color:#9ebaff}
        .entity-copy{display:flex;flex-direction:column;min-width:0;gap:4px}.entity-name{font-size:12px;font-weight:650;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.entity-state{font-size:11px;color:#93a4ba;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
        .entity-status{margin-left:auto;color:#62738b;font-size:10px}.active .entity-status{color:#74a1ff}
        .entity-wrap{min-width:0}.quick-control{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:7px 9px 2px;color:#91a4bd;font-size:10px}.quick-control input{min-width:0;flex:1;accent-color:#6d91ff}.climate-control{justify-content:flex-end}.climate-control button{width:25px;height:24px;border:1px solid #35465f;border-radius:7px;background:#23344a;color:#eaf0ff;font-size:16px;cursor:pointer}.climate-control strong{color:#fff;font-size:12px;min-width:34px;text-align:center}
        .empty{padding:30px;text-align:center;color:#91a0b5;border:1px dashed #334155;border-radius:16px}
        .error{color:#ffb4b4;background:#3a2028;border:1px solid #71323e;padding:12px;border-radius:12px;margin-bottom:14px;font-size:13px}
        .footer{display:flex;justify-content:space-between;align-items:center;margin-top:18px;color:#64748b;font-size:10px}.refresh{background:#26374d;border:1px solid #3a4a61;color:#dbeafe;border-radius:9px;padding:7px 11px;cursor:pointer}
        @media(max-width:560px){.top{align-items:flex-start}.clock{display:none}.shell{padding:14px}.rooms{grid-template-columns:1fr}}
      </style>
      <div class="shell">
        <header class="top">
          <div class="brand"><div class="logo">⌂</div><div><h1>${this.escape(this.config.title)}</h1><div class="sub">YOUR HOME · SMART CONTROL</div></div></div>
          <div class="clock"><strong>${time}</strong>${this.escape(date)}</div>
        </header>
        <div class="summary">
          <span class="pill"><b>${this._areas.length}</b> rooms</span>
          <span class="pill"><b>${this._entities.filter(e=>this.getEntityState(e.entity_id)).length}</b> discovered entities</span>
          <span class="pill"><b>${online}</b> live states</span>
        </div>
        ${this._error ? `<div class="error">${this.escape(this._error)}</div>` : ""}
        ${this._loading ? `<div class="empty">Discovering your rooms and devices…</div>` :
          `<div class="rooms">${rooms}${unassignedHtml}</div>${!rooms && !unassignedHtml ? `<div class="empty">No entities found. Assign devices to Areas in Home Assistant, then refresh.</div>` : ""}`}
        <footer class="footer"><span>Auto Home · Premium Dark · v${CARD_VERSION}</span><button class="refresh" id="refresh">↻ Refresh</button></footer>
      </div>`;
    this.shadowRoot.querySelectorAll('[data-action]').forEach(button => button.addEventListener("click", () => this.performAction(button.dataset.entity, button.dataset.action)));
    this.shadowRoot.querySelectorAll("[data-brightness]").forEach(input => input.addEventListener("change", () => this.performAction(input.dataset.brightness, "brightness", input.value)));
    this.shadowRoot.querySelector("#refresh")?.addEventListener("click", () => this.loadRegistry());
  }

  getCardSize() { return 8; }
  static getConfigElement() { return null; }
  static getStubConfig() { return {title:"Auto Home"}; }
}

if (!customElements.get("auto-home-card")) customElements.define("auto-home-card", AutoHomeCard);
window.customCards = window.customCards || [];
window.customCards.push({type:"auto-home-card",name:"Auto Home",description:"Automatically discovers Home Assistant Areas and entities in a Premium Dark dashboard."});
console.info(`%c AUTO HOME %c v${CARD_VERSION} `,"background:#3979f6;color:white;font-weight:bold;border-radius:4px","color:#94a3b8");
