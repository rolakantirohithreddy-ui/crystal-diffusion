import { startTransition, useEffect, useState } from "react";

import AuthLanding from "../components/AuthLanding";
import GenerationStudio from "../components/GenerationStudio";
import HistoryRail from "../components/HistoryRail";
import StructureViewer from "../components/StructureViewer";
import { useSession } from "../hooks/useSession";
import { createGeneration, fetchGeneration, fetchHealth, fetchHistory, fetchModels } from "../services/api";

export default function Home() {
  const session = useSession();
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState("");
  const [loading, setLoading] = useState(false);
  const [requestError, setRequestError] = useState("");
  const [health, setHealth] = useState(null);
  const [models, setModels] = useState([]);
  const [history, setHistory] = useState([]);
  const [selected, setSelected] = useState(null);

  useEffect(() => {
    if (session.status !== "authenticated") {
      return;
    }

    Promise.all([fetchHealth(), fetchModels(), fetchHistory()])
      .then(([healthResponse, modelResponse, historyResponse]) => {
        startTransition(() => {
          setHealth(healthResponse);
          setModels(modelResponse);
          setHistory(historyResponse.items);
          setSelected(historyResponse.items[0] || null);
        });
      })
      .catch((error) => {
        setRequestError(error.response?.data?.detail || error.message || "Failed to load workspace data.");
      });
  }, [session.status]);

  async function handleAuth(action, payload) {
    setAuthBusy(true);
    setAuthError("");
    try {
      await action(payload);
    } catch (error) {
      setAuthError(error.response?.data?.detail || error.message || "Authentication failed.");
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleGenerate(payload) {
    setLoading(true);
    setRequestError("");
    try {
      const generation = await createGeneration(payload);
      const historyResponse = await fetchHistory();
      const healthResponse = await fetchHealth();
      startTransition(() => {
        setSelected(generation);
        setHistory(historyResponse.items);
        setHealth(healthResponse);
      });
    } catch (error) {
      setRequestError(error.response?.data?.detail || error.message || "Generation failed.");
    } finally {
      setLoading(false);
    }
  }

  async function handleSelect(item) {
    try {
      const detail = await fetchGeneration(item.id);
      setSelected(detail);
    } catch (error) {
      setRequestError(error.response?.data?.detail || error.message || "Failed to load generation.");
    }
  }

  if (session.status !== "authenticated") {
    return (
      <AuthLanding
        busy={authBusy || session.status === "loading"}
        error={authError}
        onLogin={(payload) => handleAuth(session.login, payload)}
        onSignup={(payload) => handleAuth(session.signup, payload)}
      />
    );
  }

  return (
    <div className="dashboard-shell">
      <header className="topbar">
        <div>
          <div className="eyebrow">Production CDVAE Platform</div>
          <h1>Crystal generation command center</h1>
          <p>Secure auth, Mongo-backed history, checkpoint registry, and controlled sampling in one responsive workspace.</p>
        </div>
        <div className="topbar__actions">
          <div className="glass-pill">
            <span>{session.user?.name}</span>
            <small>{session.user?.email}</small>
          </div>
          <button type="button" className="secondary-button" onClick={session.logout}>
            Logout
          </button>
        </div>
      </header>

      <section className="hero-panels">
        <article className="hero-panel">
          <span>Backend</span>
          <strong>{health?.status || "loading"}</strong>
          <small>{health?.device || "Detecting device"}</small>
        </article>
        <article className="hero-panel">
          <span>Model</span>
          <strong>{health?.model_id || "Not loaded"}</strong>
          <small>{health?.model_loaded ? "Singleton active" : "Lazy load pending"}</small>
        </article>
        <article className="hero-panel">
          <span>History</span>
          <strong>{history.length}</strong>
          <small>Mongo generations</small>
        </article>
      </section>

      {requestError ? <div className="alert-banner">{requestError}</div> : null}

      <main className="workspace-grid">
        <div className="workspace-main">
          <GenerationStudio models={models} loading={loading} onGenerate={handleGenerate} backendHealth={health} />
          <StructureViewer generation={selected} />
        </div>
        <HistoryRail items={history} selectedId={selected?.id} onSelect={handleSelect} />
      </main>
    </div>
  );
}
