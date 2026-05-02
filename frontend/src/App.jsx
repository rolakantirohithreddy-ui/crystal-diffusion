import Home from "./pages/Home";

export default Home;

/* ══════════════════════════════════════════════════════════════
   DASHBOARD PAGE — stats + quick-actions + recent generation
══════════════════════════════════════════════════════════════ */
function DashboardPage({ generated, backendStatus, logs, antiScore, onNavigate }) {
  const stats = [
    { label: "Backend Status", value: backendStatus ? "Online" : "Offline",
      color: backendStatus ? "var(--green)" : "var(--red)", icon: "🖥" },
    { label: "Model Loaded",   value: backendStatus?.model_loaded ? "Yes" : "No",
      color: backendStatus?.model_loaded ? "var(--green)" : "var(--red)", icon: "🧠" },
    { label: "Crystals Generated", value: generated ? "1+" : "0", color: "var(--accent)", icon: "⬡" },
    { label: "Activity Logs",       value: logs.length,        color: "var(--accent)", icon: "📋" },
  ];

  return (
    <div>
      {/* Stat cards */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 16, marginBottom: 24 }}
        className="lower-grid">
        {stats.map(({ label, value, color, icon }) => (
          <div key={label} className="card" style={{ textAlign: "center", padding: "20px 16px" }}>
            <div style={{ fontSize: "1.6rem", marginBottom: 8 }}>{icon}</div>
            <div style={{ fontSize: "1.5rem", fontWeight: 800, color, marginBottom: 4 }}>{value}</div>
            <div style={{ fontSize: "0.72rem", color: "var(--text-muted)" }}>{label}</div>
          </div>
        ))}
      </div>

      {/* Quick actions */}
      <div className="card" style={{ marginBottom: 20 }}>
        <div className="card-title"><span className="card-title-icon">⚡</span>Quick Actions</div>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
          {[
            { label: "⬡ Generate Crystal",  id: "generate", cls: "btn-primary" },
            { label: "▣ Upload Dataset",     id: "upload",   cls: "btn-outline" },
            { label: "▦ Start Training",     id: "train",    cls: "btn-outline" },
            { label: "☰ Batch History",      id: "history",  cls: "btn-ghost"   },
          ].map(({ label, id, cls }) => (
            <button key={id} className={cls} onClick={() => onNavigate(id)}>
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Recent generation preview */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20 }} className="two-col">
        <div className="card">
          <div className="card-title"><span className="card-title-icon">⬡</span>Latest Generation</div>
          {generated ? (
            <div>
              <div style={{ marginBottom: 8 }}>
                <span className="badge-success">✓ Crystal available</span>
              </div>
              {[
                ["Element",  generated.element],
                ["Atoms",    Math.round(generated.params?.num_atoms)],
                ["Volume",   `${generated.params?.volume?.toFixed(2)} Å³`],
                ["Score",    generated.antigravity_score],
              ].map(([k, v]) => (
                <div className="prop-row" key={k}>
                  <span className="prop-key">{k}</span>
                  <span className="prop-value">{v}</span>
                </div>
              ))}
              <button className="btn-outline" onClick={() => onNavigate("generate")}
                style={{ marginTop: 12, width: "100%", justifyContent: "center" }}>
                View Full Details →
              </button>
            </div>
          ) : (
            <div style={{ textAlign: "center", padding: "32px 0", color: "var(--text-light)", fontSize: "0.82rem" }}>
              <div style={{ fontSize: "2rem", marginBottom: 8 }}>⬡</div>
              No crystal generated yet.<br />
              <button className="btn-primary" onClick={() => onNavigate("generate")}
                style={{ marginTop: 12 }}>
                Generate Now
              </button>
            </div>
          )}
        </div>

        <div className="card">
          <div className="card-title"><span className="card-title-icon">📋</span>Recent Activity</div>
          <div className="log-box" style={{ height: 180 }}>
            {logs.length === 0
              ? <span style={{ color: "#334155" }}>No activity yet…</span>
              : [...logs].reverse().slice(0, 20).map((line, i) => (
                <div key={i}>
                  <span className="log-line-num">{String(logs.length - i).padStart(2, "0")}</span>
                  {line}
                </div>
              ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ══════════════════════════════════════════════════════════════
   GENERATE PAGE — Controls + Viewer + Properties (3-col)
══════════════════════════════════════════════════════════════ */
function GeneratePage({ generated, onGenerate, onLog }) {
  return (
    <div>
      <div style={{
        display: "grid",
        gridTemplateColumns: "280px 1fr 280px",
        gap: 20,
        marginBottom: 20,
      }} className="gen-grid">
        <GeneratePanel onGenerate={onGenerate} onLog={onLog} />
        <CrystalViewerCard data={generated} />
        <OutputPanel data={generated} onLog={onLog} />
      </div>

      {/* Validate below */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20 }} className="two-col">
        <ValidationPanel generatedData={generated} onLog={onLog} />
        <div className="card">
          <div className="card-title"><span className="card-title-icon">ⓘ</span>Generation Tips</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {[
              ["Score = 0",  "Balanced sampling from learned distribution"],
              ["Score = +2", "Exotic / high-energy / unusual structures"],
              ["Score = -2", "Dense, stable, conventional structures"],
              ["Element",    "Sets the species for all atoms in the CIF"],
              ["Download",   "CIF files open in VESTA, Mercury, or online viewers"],
            ].map(([k, v]) => (
              <div key={k} style={{ display: "flex", gap: 10, fontSize: "0.8rem" }}>
                <span style={{
                  background: "rgba(91,94,244,0.1)", color: "var(--accent)",
                  fontWeight: 700, padding: "2px 8px", borderRadius: 6,
                  whiteSpace: "nowrap", alignSelf: "flex-start", fontSize: "0.72rem",
                }}>{k}</span>
                <span style={{ color: "var(--text-muted)", lineHeight: 1.5 }}>{v}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ══════════════════════════════════════════════════════════════
   UPLOAD PAGE
══════════════════════════════════════════════════════════════ */
function UploadPage({ onLog }) {
  return (
    <div style={{ maxWidth: 860 }}>
      <UploadPanel onLog={onLog} />
      <div className="card" style={{ marginTop: 20 }}>
        <div className="card-title"><span className="card-title-icon">ⓘ</span>Dataset Requirements</div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }} className="two-col">
          {[
            { title: "Required Columns", items: ["cif — CIF structure string", "energy_per_atom — target value (float)"] },
            { title: "Recommended Format", items: ["UTF-8 encoded CSV", "No empty CIF entries", "energy_per_atom in eV/atom"] },
            { title: "Supported Data", items: ["Materials Project exports", "ICSD / COD exports", "Custom DFT calculations"] },
            { title: "Size Limits", items: ["Minimum: 50 rows", "Recommended: 500–5000 rows", "Large files may slow parsing"] },
          ].map(({ title, items }) => (
            <div key={title} style={{
              background: "var(--content-bg)", borderRadius: 10,
              border: "1px solid var(--border)", padding: "14px 16px",
            }}>
              <div style={{ fontWeight: 700, fontSize: "0.8rem", color: "var(--accent)", marginBottom: 8 }}>{title}</div>
              {items.map(item => (
                <div key={item} style={{ fontSize: "0.78rem", color: "var(--text-muted)", marginBottom: 4 }}>
                  • {item}
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ══════════════════════════════════════════════════════════════
   TRAINING PAGE — TrainPanel + Logs side by side
══════════════════════════════════════════════════════════════ */
function TrainingPage({ onLog, logs }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20 }} className="two-col">
      <TrainPanel onLog={onLog} />
      <LogPanel logs={logs} />
    </div>
  );
}

/* ══════════════════════════════════════════════════════════════
   HISTORY PAGE — Batch generate
══════════════════════════════════════════════════════════════ */
function HistoryPage({ antiScore, onLog }) {
  return (
    <div>
      <MultiGenPanel antigravityScore={antiScore} onLog={onLog} />
      <div className="card" style={{ marginTop: 20 }}>
        <div className="card-title"><span className="card-title-icon">ⓘ</span>About Batch Generation</div>
        <p style={{ fontSize: "0.82rem", color: "var(--text-muted)", lineHeight: 1.7 }}>
          Batch generation samples 5 crystal structures simultaneously from the latent space
          using the current antigravity score from the Generate page. Each sample has different
          lattice parameters because of the stochastic reparameterization in the VAE decoder.
          Use this to explore the diversity of the learned distribution.
        </p>
      </div>
    </div>
  );
}

/* ══════════════════════════════════════════════════════════════
   ABOUT PAGE
══════════════════════════════════════════════════════════════ */
function AboutPage() {
  const sections = [
    {
      icon: "⬡", title: "What is CDVAE?",
      body: "Crystal Diffusion Variational Autoencoder (CDVAE) is a deep generative model designed to generate stable crystal structures. It learns the distribution of crystal structures from a training set and can sample new structures with desired properties.",
    },
    {
      icon: "🧠", title: "Model Architecture",
      body: "The backend uses a lightweight CrystalVAE with an 8-dimensional input (lattice parameters + atom count), a 4-dimensional latent space, and a symmetric decoder. The model is trained with a combined MSE reconstruction loss and KL divergence.",
    },
    {
      icon: "⚙", title: "Tech Stack",
      body: "Frontend: React + Vite + Recharts. Backend: FastAPI + PyTorch + pymatgen + torch-geometric. The backend exposes REST endpoints for upload, training, generation, and validation.",
    },
    {
      icon: "📁", title: "CIF Files",
      body: "Crystallographic Information Files (CIF) are the standard format for crystal structures. Generated CIFs can be opened in VESTA, Mercury, CrystalMaker, or online viewers like sciencecodons.com.",
    },
    {
      icon: "✦", title: "Antigravity Score",
      body: "The antigravity score is a custom conditioning parameter that shifts the latent vector before decoding. Positive scores bias toward exotic/high-energy structures; negative scores toward denser/stable ones.",
    },
    {
      icon: "🔍", title: "Validation",
      body: "Generated structures are validated by checking minimum interatomic distances (must be > 0.5 Å to avoid unphysical atom overlap) and volume constraints from the training distribution.",
    },
  ];

  return (
    <div>
      <div style={{
        display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20, marginBottom: 20,
      }} className="two-col">
        {sections.map(({ icon, title, body }) => (
          <div key={title} className="card">
            <div className="card-title">
              <span className="card-title-icon">{icon}</span>
              {title}
            </div>
            <p style={{ fontSize: "0.82rem", color: "var(--text-muted)", lineHeight: 1.7 }}>{body}</p>
          </div>
        ))}
      </div>

      <div className="card" style={{ textAlign: "center", padding: "32px" }}>
        <div style={{ fontSize: "2.5rem", marginBottom: 12 }}>⬡</div>
        <h2 style={{ fontSize: "1.1rem", fontWeight: 700, color: "var(--text-primary)", marginBottom: 8 }}>
          AI Crystal Generator
        </h2>
        <p style={{ fontSize: "0.82rem", color: "var(--text-muted)", maxWidth: 500, margin: "0 auto" }}>
          Built with FastAPI · PyTorch · React · pymatgen<br />
          Empowering materials discovery with artificial intelligence.
        </p>
        <div style={{ display: "flex", gap: 12, justifyContent: "center", marginTop: 20 }}>
          <a href="http://localhost:8000/docs" target="_blank" rel="noreferrer"
            className="btn-outline" style={{ textDecoration: "none" }}>
            API Docs (Swagger)
          </a>
          <a href="http://localhost:8000/" target="_blank" rel="noreferrer"
            className="btn-ghost" style={{ textDecoration: "none" }}>
            Backend Health
          </a>
        </div>
      </div>
    </div>
  );
}

/* ══════════════════════════════════════════════════════════════
   CIF PARSER — extracts atom positions and lattice from CIF text
══════════════════════════════════════════════════════════════ */
function parseCIF(cifText) {
  if (!cifText) return null;

  // Extract lattice parameters
  const getVal = (key) => {
    const m = cifText.match(new RegExp(`${key}\\s+([\\d.+-]+)`));
    return m ? parseFloat(m[1]) : null;
  };

  const a     = getVal("_cell_length_a");
  const b     = getVal("_cell_length_b");
  const c     = getVal("_cell_length_c");
  const alpha = getVal("_cell_angle_alpha");
  const beta  = getVal("_cell_angle_beta");
  const gamma = getVal("_cell_angle_gamma");
  const vol   = getVal("_cell_volume");
  const formula = (cifText.match(/_chemical_formula_sum\s+'?([^'\n]+)'?/) || [])[1]?.trim();
  const spaceGroup = (cifText.match(/_symmetry_space_group_name_H-M\s+'?([^'\n]+)'?/) || [])[1]?.trim();

  if (!a || !b || !c) return null;

  // Build lattice matrix (fractional → cartesian)
  const toRad = (deg) => deg * Math.PI / 180;
  const cosA = Math.cos(toRad(alpha || 90));
  const cosB = Math.cos(toRad(beta  || 90));
  const cosG = Math.cos(toRad(gamma || 90));
  const sinG = Math.sin(toRad(gamma || 90));
  const cZ   = Math.sqrt(Math.max(0, c * c - Math.pow(c * cosB, 2) - Math.pow((c * (cosA - cosB * cosG)) / sinG, 2)));

  const lattice = [
    [a,             0,   0],
    [b * cosG, b * sinG, 0],
    [c * cosB, c * (cosA - cosB * cosG) / sinG, cZ],
  ];

  // Extract atom site block
  const atoms = [];
  const lines = cifText.split("\n");
  let inAtomLoop = false;
  let colIdx = { type: -1, fx: -1, fy: -1, fz: -1 };
  let colCount = 0;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (line.startsWith("_atom_site_type_symbol")) { inAtomLoop = true; colIdx.type = colCount++; continue; }
    if (line.startsWith("_atom_site_label"))               { colCount++; continue; }
    if (line.startsWith("_atom_site_symmetry_multiplicity")){ colCount++; continue; }
    if (line.startsWith("_atom_site_fract_x"))             { colIdx.fx = colCount++; continue; }
    if (line.startsWith("_atom_site_fract_y"))             { colIdx.fy = colCount++; continue; }
    if (line.startsWith("_atom_site_fract_z"))             { colIdx.fz = colCount++; continue; }
    if (line.startsWith("_atom_site_occupancy"))           { colCount++; continue; }

    if (inAtomLoop && line && !line.startsWith("_") && !line.startsWith("loop_") && !line.startsWith("#")) {
      const parts = line.split(/\s+/);
      if (parts.length >= Math.max(colIdx.fx, colIdx.fy, colIdx.fz) + 1) {
        const fx = parseFloat(parts[colIdx.fx]);
        const fy = parseFloat(parts[colIdx.fy]);
        const fz = parseFloat(parts[colIdx.fz]);
        const sym = parts[colIdx.type] || "X";
        if (!isNaN(fx) && !isNaN(fy) && !isNaN(fz)) {
          // Convert fractional → cartesian
          const cx = fx * lattice[0][0] + fy * lattice[1][0] + fz * lattice[2][0];
          const cy = fx * lattice[0][1] + fy * lattice[1][1] + fz * lattice[2][1];
          const cz = fx * lattice[0][2] + fy * lattice[1][2] + fz * lattice[2][2];
          atoms.push({ sym, fx, fy, fz, cx, cy, cz });
        }
      }
    }
  }

  return { a, b, c, alpha, beta, gamma, vol, formula, spaceGroup, lattice, atoms };
}

/* ══════════════════════════════════════════════════════════════
   CRYSTAL VIEWER CARD — renders actual parsed CIF structure
══════════════════════════════════════════════════════════════ */
function CrystalViewerCard({ data }) {
  const [angle, setAngle] = useState(0);

  const cif  = data?.cif_base64 ? atob(data.cif_base64) : null;
  const parsed = cif ? parseCIF(cif) : null;

  // Project 3D cartesian → 2D screen using isometric-style projection
  const project = (cx, cy, cz, angleRad) => {
    const cosA = Math.cos(angleRad), sinA = Math.sin(angleRad);
    const rx = cx * cosA - cz * sinA;
    const rz = cx * sinA + cz * cosA;
    return { sx: rx, sy: cy - rz * 0.4 };
  };

  // Build projected atoms + find bounding box for auto-scaling
  let projected = [];
  if (parsed?.atoms?.length > 0) {
    const angleRad = (angle * Math.PI) / 180;
    projected = parsed.atoms.map((atom) => ({
      ...atom,
      ...project(atom.cx, atom.cy, atom.cz, angleRad),
    }));

    const xs = projected.map(p => p.sx);
    const ys = projected.map(p => p.sy);
    const minX = Math.min(...xs), maxX = Math.max(...xs);
    const minY = Math.min(...ys), maxY = Math.max(...ys);
    const rangeX = maxX - minX || 1;
    const rangeY = maxY - minY || 1;
    const svgSize = 220;
    const pad = 24;
    const scaleVal = Math.min((svgSize - 2 * pad) / rangeX, (svgSize - 2 * pad) / rangeY);
    projected = projected.map(p => ({
      ...p,
      sx: pad + (p.sx - minX) * scaleVal,
      sy: pad + (p.sy - minY) * scaleVal,
    }));
  }

  // Sort by depth (z) so front atoms draw on top
  const sorted = [...projected].sort((a, b) => a.cz - b.cz);

  // Find bonds: pairs within 3.5 Å
  const bonds = [];
  for (let i = 0; i < projected.length; i++) {
    for (let j = i + 1; j < projected.length; j++) {
      const a = projected[i], bAtom = projected[j];
      const dist = Math.sqrt(
        Math.pow(a.cx - bAtom.cx, 2) +
        Math.pow(a.cy - bAtom.cy, 2) +
        Math.pow(a.cz - bAtom.cz, 2)
      );
      if (dist < 3.5) bonds.push([a, bAtom]);
    }
  }

  const svgSize = 220;

  return (
    <div className="card" style={{ display: "flex", flexDirection: "column" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
        <div className="card-title" style={{ marginBottom: 0 }}>
          <span className="card-title-icon">⬡</span>
          Crystal Structure (3D View)
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button className="btn-ghost" style={{ padding: "4px 10px", fontSize: "0.9rem" }}
            onClick={() => setAngle(a => (a + 30) % 360)} title="Rotate">↻</button>
          <button className="btn-ghost" style={{ padding: "4px 10px", fontSize: "0.9rem" }}
            onClick={() => setAngle(0)} title="Reset">⊙</button>
        </div>
      </div>

      {/* SVG viewer */}
      <div style={{
        flex: 1, minHeight: 240,
        background: "linear-gradient(135deg, #f8f9ff 0%, #eef0ff 100%)",
        borderRadius: 10, border: "1px solid #e0e4f5",
        display: "flex", alignItems: "center", justifyContent: "center",
        flexDirection: "column", gap: 8, overflow: "hidden",
      }}>
        {parsed && projected.length > 0 ? (
          <svg width={svgSize} height={svgSize} viewBox={`0 0 ${svgSize} ${svgSize}`}>
            {/* Unit cell outline (lattice edges) */}
            <rect x="10" y="10" width={svgSize - 20} height={svgSize - 20}
              fill="none" stroke="#c7d2fe" strokeWidth="0.5" strokeDasharray="4,3" opacity="0.5" />

            {/* Bonds */}
            {bonds.map(([a, b], i) => (
              <line key={`bond-${i}`}
                x1={a.sx} y1={a.sy} x2={b.sx} y2={b.sy}
                stroke="#a5b4fc" strokeWidth="1.5" opacity="0.6"
              />
            ))}

            {/* Atoms (sorted back to front) */}
            {sorted.map((atom, i) => {
              const r = 6;
              const fill = atom.sym === (data?.element || "C") ? "#5b5ef4" : "#818cf8";
              return (
                <g key={`atom-${i}`}>
                  <circle cx={atom.sx} cy={atom.sy} r={r + 1}
                    fill={fill} opacity="0.15" />
                  <circle cx={atom.sx} cy={atom.sy} r={r}
                    fill={fill} opacity="0.9" />
                  <circle cx={atom.sx - r * 0.3} cy={atom.sy - r * 0.3} r={r * 0.3}
                    fill="white" opacity="0.35" />
                  <title>{atom.sym} ({atom.fx.toFixed(3)}, {atom.fy.toFixed(3)}, {atom.fz.toFixed(3)})</title>
                </g>
              );
            })}
          </svg>
        ) : (
          <>
            <svg width="120" height="120" viewBox="0 0 160 160" fill="none" opacity="0.25">
              {[[80,20],[130,50],[130,110],[80,140],[30,110],[30,50]].map(([cx,cy],i)=>(
                <circle key={i} cx={cx} cy={cy} r={10} fill="#5b5ef4" />
              ))}
              {[[80,20,130,50],[130,50,130,110],[130,110,80,140],[80,140,30,110],[30,110,30,50],[30,50,80,20]].map(([x1,y1,x2,y2],i)=>(
                <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#a5b4fc" strokeWidth="1.5" />
              ))}
            </svg>
            <p style={{ fontSize: "0.75rem", color: "#94a3b8" }}>
              Generate a crystal to view its structure
            </p>
          </>
        )}
      </div>

      {/* Stats row */}
      {parsed ? (
        <div style={{ display: "flex", justifyContent: "space-around", marginTop: 10 }}>
          {[
            [parsed.atoms.length, "atoms"],
            [`${parsed.a?.toFixed(2)}Å`, "a"],
            [`${parsed.b?.toFixed(2)}Å`, "b"],
            [`${parsed.c?.toFixed(2)}Å`, "c"],
          ].map(([val, lbl]) => (
            <div key={lbl} style={{ textAlign: "center" }}>
              <div style={{ fontSize: "0.78rem", fontWeight: 700, color: "var(--accent)" }}>{val}</div>
              <div style={{ fontSize: "0.64rem", color: "var(--text-light)" }}>{lbl}</div>
            </div>
          ))}
        </div>
      ) : (
        <div style={{ display: "flex", gap: 20, marginTop: 10, justifyContent: "center" }}>
          <span style={{ display: "flex", alignItems: "center", gap: 6, fontSize: "0.73rem", color: "#64748b" }}>
            <span style={{ width: 9, height: 9, borderRadius: "50%", background: "#5b5ef4", display: "inline-block" }} />
            {data?.element || "C"}
          </span>
          <span style={{ display: "flex", alignItems: "center", gap: 6, fontSize: "0.73rem", color: "#64748b" }}>
            <span style={{ width: 9, height: 9, borderRadius: "50%", background: "#818cf8", display: "inline-block" }} />
            Other Atom
          </span>
        </div>
      )}
    </div>
  );
}
