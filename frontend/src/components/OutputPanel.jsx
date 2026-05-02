// OutputPanel.jsx — Show generated crystal parameters + CIF download
export default function OutputPanel({ data, onLog }) {
  if (!data) return (
    <div className="card" style={{ display: "flex", flexDirection: "column" }}>
      <div className="card-title">
        <span className="card-title-icon">▦</span>
        Generated Properties
      </div>
      <div style={{
        flex: 1, display: "flex", alignItems: "center", justifyContent: "center",
        minHeight: 180, color: "#94a3b8", fontSize: "0.82rem", textAlign: "center",
        flexDirection: "column", gap: 8,
      }}>
        <span style={{ fontSize: "2rem" }}>⬡</span>
        <span>No crystal generated yet.</span>
        <span style={{ fontSize: "0.72rem" }}>Use the Generation Controls panel.</span>
      </div>
    </div>
  );

  const { params, cif_base64, antigravity_score, element } = data;

  // Decode CIF and parse real values from it
  const cifText = cif_base64 ? atob(cif_base64) : "";

  const getCIFVal = (key) => {
    const m = cifText.match(new RegExp(`${key}\\s+([\\d.+-]+)`));
    return m ? parseFloat(m[1]) : null;
  };

  const cifA     = getCIFVal("_cell_length_a")   ?? params?.a;
  const cifB     = getCIFVal("_cell_length_b")   ?? params?.b;
  const cifC     = getCIFVal("_cell_length_c")   ?? params?.c;
  const cifAlpha = getCIFVal("_cell_angle_alpha") ?? params?.alpha;
  const cifBeta  = getCIFVal("_cell_angle_beta")  ?? params?.beta;
  const cifGamma = getCIFVal("_cell_angle_gamma") ?? params?.gamma;
  const cifVol   = getCIFVal("_cell_volume")      ?? params?.volume;
  const cifZ     = getCIFVal("_cell_formula_units_Z");

  const formulaMatch = cifText.match(/_chemical_formula_sum\s+'?([^'\n\r]+)'?/);
  const formula = formulaMatch ? formulaMatch[1].trim() : `${element}${Math.round(params?.num_atoms ?? 1)}`;

  const spaceGroupMatch = cifText.match(/_symmetry_space_group_name_H-M\s+'?([^'\n\r]+)'?/);
  const spaceGroup = spaceGroupMatch ? spaceGroupMatch[1].trim() : "P 1";

  // Count atoms from CIF atom lines
  const atomLines = (cifText.match(/^\s+[A-Z][a-z]?\s+\w+\s+\d+\s+[\d.]+/gm) || []);
  const numAtoms = atomLines.length || Math.round(params?.num_atoms ?? 1);

  const handleDownload = () => {
    const blob = new Blob([cifText], { type: "text/plain" });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement("a");
    a.href = url; a.download = `crystal_${element}_score${antigravity_score}.cif`;
    a.click(); URL.revokeObjectURL(url);
    onLog?.(`Downloaded CIF: crystal_${element}_score${antigravity_score}.cif`);
  };

  const handleCopy = () => {
    navigator.clipboard.writeText(cifText).then(() => onLog?.("CIF data copied to clipboard"));
  };

  const fmt = (v, d = 2) => (v != null && !isNaN(v)) ? Number(v).toFixed(d) : "—";

  return (
    <div className="card" style={{ display: "flex", flexDirection: "column", gap: 0 }}>
      <div className="card-title">
        <span className="card-title-icon">▦</span>
        Generated Properties
      </div>

      {/* Success badge */}
      <div style={{ marginBottom: 12 }}>
        <span className="badge-success">✓ Crystal generated successfully!</span>
      </div>

      {/* Property rows */}
      <div style={{ flex: 1 }}>

        {/* Formula + atoms */}
        <div className="prop-row">
          <span className="prop-key">Formula</span>
          <span className="prop-value" style={{ fontFamily: "monospace", letterSpacing: 1 }}>{formula}</span>
        </div>
        <div className="prop-row">
          <span className="prop-key">Number of Atoms</span>
          <span className="prop-value">{numAtoms}</span>
        </div>
        <div className="prop-row">
          <span className="prop-key">Volume (Å³)</span>
          <span className="prop-value">{fmt(cifVol)}</span>
        </div>
        {cifZ && (
          <div className="prop-row">
            <span className="prop-key">Formula Units Z</span>
            <span className="prop-value">{Math.round(cifZ)}</span>
          </div>
        )}

        {/* Lattice section header */}
        <div style={{
          fontSize: "0.7rem", fontWeight: 700, color: "#64748b",
          textTransform: "uppercase", letterSpacing: "0.05em",
          padding: "10px 0 4px",
        }}>
          Lattice Parameters (Å)
        </div>
        {[["a", cifA], ["b", cifB], ["c", cifC]].map(([k, v]) => (
          <div className="prop-row" key={k} style={{ paddingLeft: 8 }}>
            <span className="prop-key">{k}</span>
            <span className="prop-value">{fmt(v)}</span>
          </div>
        ))}

        {/* Angles section header */}
        <div style={{
          fontSize: "0.7rem", fontWeight: 700, color: "#64748b",
          textTransform: "uppercase", letterSpacing: "0.05em",
          padding: "10px 0 4px",
        }}>
          Angles (°)
        </div>
        {[["α", cifAlpha], ["β", cifBeta], ["γ", cifGamma]].map(([k, v]) => (
          <div className="prop-row" key={k} style={{ paddingLeft: 8 }}>
            <span className="prop-key">{k}</span>
            <span className="prop-value">{fmt(v)}</span>
          </div>
        ))}

        <div className="prop-row">
          <span className="prop-key">Space Group</span>
          <span className="prop-value">{spaceGroup}</span>
        </div>
        <div className="prop-row">
          <span className="prop-key">Antigravity Score</span>
          <span className="prop-value" style={{ color: "var(--accent)" }}>{antigravity_score}</span>
        </div>
      </div>

      {/* Action buttons */}
      {cif_base64 && (
        <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
          <button className="btn-outline" onClick={handleDownload}
            style={{ flex: 1, justifyContent: "center", fontSize: "0.75rem" }}>
            ⬇ Download CIF
          </button>
          <button className="btn-ghost" onClick={handleCopy}
            style={{ flex: 1, justifyContent: "center", fontSize: "0.75rem" }}>
            ⧉ Copy Data
          </button>
        </div>
      )}
    </div>
  );
}
