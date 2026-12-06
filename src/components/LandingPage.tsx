import React from 'react';
import { ArrowRight, Code2, Sparkles } from 'lucide-react';
import { BrandMark } from './BrandMark';

interface LandingPageProps {
  onLaunchStudio: (initialStep?: 'script' | 'media' | 'cut' | 'storyboard' | 'edit') => void;
  onOpenApiDocs: () => void;
}

export const LandingPage: React.FC<LandingPageProps> = ({
  onLaunchStudio,
  onOpenApiDocs,
}) => {
  return (
    <div>
      <header className="top-landing scrolled">
        <div className="wrap">
          <a className="logo" href="#top" aria-label="MotionForge home">
            <BrandMark size={26} />
            MotionForge
          </a>
          <nav aria-label="Sections">
            <button type="button" onClick={onOpenApiDocs}>
              DSL Spec
            </button>
          </nav>
          <button
            type="button"
            className="btn p"
            style={{ marginLeft: 'auto' }}
            onClick={() => onLaunchStudio('script')}
          >
            New Project
          </button>
        </div>
      </header>

      <main id="top" style={{ paddingTop: 120, paddingBottom: 96 }}>
        <div className="wrap hero-slogan" style={{ textAlign: 'center', maxWidth: 780, marginInline: 'auto' }}>
          <p className="eyebrow" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Sparkles size={14} style={{ color: 'var(--accent)' }} /> Local Scene DSL · Playwright + FFmpeg
          </p>
          <h1 style={{ marginTop: 14 }}>
            Script to finished <em>motion video</em>, zero fake templates.
          </h1>
          <p className="hero-sub" style={{ marginTop: 14 }}>
            Start from an empty project. Write your script or drop a voice-over, compile validated
            Scene DSL blocks, and export constant-30fps H.264 MP4 mastered to -14 LUFS.
          </p>
          <div style={{ display: 'flex', gap: 12, justifyContent: 'center', marginTop: 28, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn p big"
              onClick={() => onLaunchStudio('script')}
            >
              Start empty project <ArrowRight size={16} />
            </button>
            <button type="button" className="btn big" onClick={onOpenApiDocs}>
              <Code2 size={16} /> View Scene DSL Spec
            </button>
          </div>
        </div>
      </main>
    </div>
  );
};
