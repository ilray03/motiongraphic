import React, { useEffect, useState } from 'react';
import type { AiConfig, LibraryAsset, Project, StudioStep, StylePreset } from './types/project';
import {
  createEmptyProject,
  DEFAULT_AI_CONFIG,
  DEFAULT_LIBRARY_ASSETS,
  STYLE_PRESETS,
} from './data/presets';
import { LandingPage } from './components/LandingPage';
import { StudioShell } from './components/StudioShell';
import { ApiDocsModal } from './components/ApiDocsModal';

const STORAGE_KEYS = {
  project: 'motionforge_project_v2',
  styles: 'motionforge_styles_v2',
  assets: 'motionforge_assets_v2',
  ai: 'motionforge_ai_v2',
};

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export const App: React.FC = () => {
  const [route, setRoute] = useState<'landing' | 'studio'>(() =>
    window.location.hash === '#/landing' ? 'landing' : 'studio',
  );
  const [apiModalOpen, setApiModalOpen] = useState(false);

  const [project, setProject] = useState<Project>(() =>
    readStorage(STORAGE_KEYS.project, createEmptyProject()),
  );
  const [styles, setStyles] = useState<StylePreset[]>(STYLE_PRESETS);
  const [assets, setAssets] = useState<LibraryAsset[]>(() =>
    readStorage(STORAGE_KEYS.assets, DEFAULT_LIBRARY_ASSETS),
  );
  const [aiConfig, setAiConfig] = useState<AiConfig>(() =>
    readStorage(STORAGE_KEYS.ai, DEFAULT_AI_CONFIG),
  );

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEYS.project,
        JSON.stringify({ ...project, media: { ...project.media, url: undefined } }),
      );
    } catch {
      // Ignore quota errors
    }
  }, [project]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.styles, JSON.stringify(styles));
    } catch {}
  }, [styles]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.assets, JSON.stringify(assets));
    } catch {}
  }, [assets]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.ai, JSON.stringify(aiConfig));
    } catch {}
  }, [aiConfig]);

  const launchStudio = (step?: StudioStep) => {
    if (step) {
      setProject((p) => ({ ...p, activeStep: step }));
    }
    window.location.hash = '#/studio';
    setRoute('studio');
    window.scrollTo({ top: 0 });
  };

  const backToLanding = () => {
    window.location.hash = '#/landing';
    setRoute('landing');
    window.scrollTo({ top: 0 });
  };

  return (
    <>
      {route === 'landing' ? (
        <LandingPage
          onLaunchStudio={launchStudio}
          onOpenApiDocs={() => setApiModalOpen(true)}
        />
      ) : (
        <StudioShell
          project={project}
          styles={styles}
          assets={assets}
          aiConfig={aiConfig}
          onUpdateProject={setProject}
          onUpdateStyles={setStyles}
          onUpdateAssets={setAssets}
          onUpdateAiConfig={setAiConfig}
          onResetDemo={() => setProject(createEmptyProject())}
          onBackToLanding={backToLanding}
        />
      )}

      {apiModalOpen && (
        <ApiDocsModal project={project} onClose={() => setApiModalOpen(false)} />
      )}
    </>
  );
};

export default App;
