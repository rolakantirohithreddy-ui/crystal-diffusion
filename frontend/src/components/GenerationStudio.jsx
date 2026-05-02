import { useEffect, useState } from "react";

const ELEMENT_OPTIONS = ["C", "Si", "O", "N", "H", "Al", "Fe", "Ti", "Na", "Cl", "P", "S"];

function NumberField({ label, name, value, onChange, step = "0.1", min, placeholder }) {
  return (
    <label className="field">
      <span>{label}</span>
      <input
        name={name}
        type="number"
        value={value}
        step={step}
        min={min}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}

export default function GenerationStudio({ models, loading, onGenerate, backendHealth }) {
  const [form, setForm] = useState({
    checkpoint_name: models[0]?.checkpoint_name || "",
    elements: ["C", "Si", "O"],
    num_atoms: "12",
    lattice: { a: "7.2", b: "7.2", c: "7.2", alpha: "90", beta: "90", gamma: "90" },
    target_properties: { energy_min: "-1.5", energy_max: "1.0", density_min: "1.5", density_max: "5.0" },
    min_interatomic_distance: "1.4",
    candidate_pool_size: "24",
    max_attempts: "64",
  });

  useEffect(() => {
    if (!form.checkpoint_name && models[0]?.checkpoint_name) {
      setForm((current) => ({ ...current, checkpoint_name: models[0].checkpoint_name }));
    }
  }, [form.checkpoint_name, models]);

  const toggleElement = (element) => {
    setForm((current) => ({
      ...current,
      elements: current.elements.includes(element)
        ? current.elements.filter((item) => item !== element)
        : [...current.elements, element],
    }));
  };

  const updateTopLevel = (field, value) => {
    setForm((current) => ({ ...current, [field]: value }));
  };

  const updateNested = (group, field, value) => {
    setForm((current) => ({
      ...current,
      [group]: {
        ...current[group],
        [field]: value,
      },
    }));
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    onGenerate({
      checkpoint_name: form.checkpoint_name || undefined,
      elements: form.elements,
      num_atoms: Number(form.num_atoms),
      lattice: {
        a: Number(form.lattice.a),
        b: Number(form.lattice.b),
        c: Number(form.lattice.c),
        alpha: Number(form.lattice.alpha),
        beta: Number(form.lattice.beta),
        gamma: Number(form.lattice.gamma),
      },
      target_properties: {
        energy_min: Number(form.target_properties.energy_min),
        energy_max: Number(form.target_properties.energy_max),
        density_min: Number(form.target_properties.density_min),
        density_max: Number(form.target_properties.density_max),
      },
      min_interatomic_distance: Number(form.min_interatomic_distance),
      candidate_pool_size: Number(form.candidate_pool_size),
      max_attempts: Number(form.max_attempts),
    });
  };

  return (
    <form className="studio-card" onSubmit={handleSubmit}>
      <div className="panel-heading">
        <div>
          <div className="eyebrow">Generation Studio</div>
          <h3>Constraint-aware crystal sampling</h3>
        </div>
        <div className="health-pill">
          <span className="health-pill__dot" />
          {backendHealth?.model_loaded ? backendHealth.model_id || "Model ready" : "Model pending"}
        </div>
      </div>

      <div className="studio-grid">
        <label className="field">
          <span>Checkpoint</span>
          <select value={form.checkpoint_name} onChange={(event) => updateTopLevel("checkpoint_name", event.target.value)}>
            {models.map((model) => (
              <option key={model.checkpoint_name} value={model.checkpoint_name}>
                {model.checkpoint_name}
              </option>
            ))}
          </select>
        </label>

        <NumberField
          label="Atoms count"
          name="num_atoms"
          min="1"
          step="1"
          placeholder="12"
          value={form.num_atoms}
          onChange={(value) => updateTopLevel("num_atoms", value)}
        />
      </div>

      <div className="chip-picker">
        <span className="field__label">Elements</span>
        <div className="chip-picker__grid">
          {ELEMENT_OPTIONS.map((element) => (
            <label key={element} className="chip-option">
              <input type="checkbox" checked={form.elements.includes(element)} onChange={() => toggleElement(element)} />
              <span>{element}</span>
            </label>
          ))}
        </div>
      </div>

      <div className="sub-grid">
        <NumberField label="a" name="lattice_a" value={form.lattice.a} onChange={(value) => updateNested("lattice", "a", value)} />
        <NumberField label="b" name="lattice_b" value={form.lattice.b} onChange={(value) => updateNested("lattice", "b", value)} />
        <NumberField label="c" name="lattice_c" value={form.lattice.c} onChange={(value) => updateNested("lattice", "c", value)} />
        <NumberField label="alpha" name="alpha" value={form.lattice.alpha} onChange={(value) => updateNested("lattice", "alpha", value)} />
        <NumberField label="beta" name="beta" value={form.lattice.beta} onChange={(value) => updateNested("lattice", "beta", value)} />
        <NumberField label="gamma" name="gamma" value={form.lattice.gamma} onChange={(value) => updateNested("lattice", "gamma", value)} />
      </div>

      <div className="sub-grid">
        <NumberField label="Energy min" name="energy_min" value={form.target_properties.energy_min} onChange={(value) => updateNested("target_properties", "energy_min", value)} />
        <NumberField label="Energy max" name="energy_max" value={form.target_properties.energy_max} onChange={(value) => updateNested("target_properties", "energy_max", value)} />
        <NumberField label="Density min" name="density_min" value={form.target_properties.density_min} onChange={(value) => updateNested("target_properties", "density_min", value)} />
        <NumberField label="Density max" name="density_max" value={form.target_properties.density_max} onChange={(value) => updateNested("target_properties", "density_max", value)} />
      </div>

      <div className="studio-grid">
        <NumberField
          label="Min interatomic distance"
          name="min_interatomic_distance"
          value={form.min_interatomic_distance}
          onChange={(value) => updateTopLevel("min_interatomic_distance", value)}
        />
        <NumberField
          label="Candidate pool size"
          name="candidate_pool_size"
          value={form.candidate_pool_size}
          step="1"
          onChange={(value) => updateTopLevel("candidate_pool_size", value)}
        />
        <NumberField
          label="Max attempts"
          name="max_attempts"
          value={form.max_attempts}
          step="1"
          onChange={(value) => updateTopLevel("max_attempts", value)}
        />
      </div>

      <button className="primary-button" type="submit" disabled={loading}>
        {loading ? "Generating..." : "Generate Crystal"}
      </button>
    </form>
  );
}
