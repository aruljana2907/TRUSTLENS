import React, { useState, useEffect, useRef } from 'react';
import InputScreen, { SAMPLE_A, SAMPLE_B } from './components/InputScreen';
import LoadingScreen, { STAGES } from './components/LoadingScreen';
import ResultsDashboard from './components/ResultsDashboard';
import MutationPanel from './components/MutationPanel';
import AITextPanel from './components/AITextPanel';
import { investigateText, loadDemoFile } from './api';

export default function App() {
  const [activeTab, setActiveTab] = useState('investigate'); // 'investigate' | 'mutation' | 'ai-text'
  const [status, setStatus] = useState('idle'); // 'idle' | 'loading' | 'results'
  const [inputText, setInputText] = useState(SAMPLE_A);
  const [selectedSample, setSelectedSample] = useState('A');
  const [demoMode, setDemoMode] = useState(true); // Default to Demo Mode for instant offline preview
  const [sourceUrlData, setSourceUrlData] = useState(null);
  const [sourceImageData, setSourceImageData] = useState(null);
  const [currentStage, setCurrentStage] = useState(0);
  const [investigationData, setInvestigationData] = useState(null);
  const [errorMessage, setErrorMessage] = useState(null);

  const handleStartInvestigation = async (
    overrideText = null,
    urlMetadata = null,
    imageMetadata = null
  ) => {
    const textToInvestigate = (typeof overrideText === 'string' ? overrideText : inputText).trim();
    if (!textToInvestigate) return;

    if (imageMetadata) {
      setSourceImageData(imageMetadata);
      setSourceUrlData(null);
      setInputText(textToInvestigate);
    } else if (urlMetadata) {
      setSourceUrlData(urlMetadata);
      setSourceImageData(null);
      setInputText(textToInvestigate);
    } else {
      setSourceUrlData(null);
      setSourceImageData(null);
    }

    setStatus('loading');
    setCurrentStage(0);
    setErrorMessage(null);

    try {
      let data;

      if (demoMode) {
        // Determine which demo file to load based on sample choice or text keywords
        const isSampleB =
          selectedSample === 'B' ||
          textToInvestigate.toLowerCase().includes('who') ||
          textToInvestigate.toLowerCase().includes('physical activity');
        const demoFilename = isSampleB ? 'demo_true.json' : 'demo_false.json';

        // Wait at least 1.5s to show the staged progress transition
        const [demoData] = await Promise.all([
          loadDemoFile(demoFilename),
          new Promise((resolve) => setTimeout(resolve, 1500)),
        ]);

        data = demoData;
      } else {
        // Live API call to FastAPI backend
        data = await investigateText(textToInvestigate);
      }

      // Complete all stage indicators
      setCurrentStage(STAGES.length);

      // Brief delay so user sees final stage completed before transition
      setTimeout(() => {
        setInvestigationData(data);
        setStatus('results');
      }, 400);

    } catch (err) {
      console.error('Investigation failed:', err);
      setStatus('idle');
      setErrorMessage(err.message || 'An unexpected error occurred during investigation.');
    }
  };

  const handleReset = () => {
    setStatus('idle');
    if (sourceImageData?.thumbnail && sourceImageData.thumbnail.startsWith('blob:')) {
      URL.revokeObjectURL(sourceImageData.thumbnail);
    }
    setSourceImageData(null);
    setSourceUrlData(null);
    setErrorMessage(null);
  };

  return (
    <div className="min-h-screen bg-navy-950 text-slate-100 flex flex-col justify-between">
      {/* Top ambient glow gradient */}
      <div className="fixed top-0 left-1/2 -translate-x-1/2 w-full max-w-4xl h-48 bg-rose-500/5 blur-[120px] pointer-events-none rounded-full" />

      {/* Top HUD Navigation Header */}
      <header className="sticky top-0 z-40 bg-navy-950/80 backdrop-blur-md border-b border-white/10">
        <div className="max-w-5xl mx-auto px-4 h-14 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse" />
              <span className="font-bold text-sm tracking-wider font-mono text-white">
                TRUST<span className="text-rose-500">LENS</span>
              </span>
            </div>
            <span className="text-xs text-slate-600 hidden sm:inline">|</span>
            <span className="text-[11px] font-mono text-slate-400 uppercase tracking-widest hidden sm:inline">
              Forensic Intelligence HUD
            </span>
          </div>

          {/* Navigation Mode Switcher */}
          <nav className="flex items-center gap-1.5 p-1 rounded-lg bg-navy-900/90 border border-white/10">
            <button
              type="button"
              onClick={() => setActiveTab('investigate')}
              className={`px-3 py-1.5 rounded-md text-xs font-mono font-medium transition-all cursor-pointer ${
                activeTab === 'investigate'
                  ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40 shadow-sm'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-white/5 border border-transparent'
              }`}
            >
              Investigation
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('mutation')}
              className={`px-3 py-1.5 rounded-md text-xs font-mono font-medium transition-all cursor-pointer ${
                activeTab === 'mutation'
                  ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40 shadow-sm'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-white/5 border border-transparent'
              }`}
            >
              Claim Mutation
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('ai-text')}
              className={`px-3 py-1.5 rounded-md text-xs font-mono font-medium transition-all cursor-pointer ${
                activeTab === 'ai-text'
                  ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40 shadow-sm'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-white/5 border border-transparent'
              }`}
            >
              AI Text Indicators
            </button>
          </nav>
        </div>
      </header>

      {/* Main content body */}
      <main className="flex-1">
        {activeTab === 'investigate' && (
          <>
            {status === 'idle' && (
              <InputScreen
                inputText={inputText}
                setInputText={setInputText}
                demoMode={demoMode}
                setDemoMode={setDemoMode}
                onInvestigate={() => handleStartInvestigation()}
                onInvestigateFromUrl={(data) => handleStartInvestigation(data.text, data)}
                onInvestigateFromImage={({ text, imageInfo }) =>
                  handleStartInvestigation(text, null, imageInfo)
                }
                selectedSample={selectedSample}
                setSelectedSample={setSelectedSample}
                errorMessage={errorMessage}
                onClearError={() => setErrorMessage(null)}
              />
            )}

            {status === 'loading' && (
              <LoadingScreen currentStage={currentStage} />
            )}

            {status === 'results' && (
              <ResultsDashboard
                investigationData={investigationData}
                originalText={inputText}
                sourceUrlData={sourceUrlData}
                sourceImageData={sourceImageData}
                onReset={handleReset}
              />
            )}
          </>
        )}

        {activeTab === 'mutation' && (
          <div className="max-w-4xl mx-auto px-4 py-10 animate-in fade-in duration-300">
            <MutationPanel />
          </div>
        )}

        {activeTab === 'ai-text' && (
          <div className="max-w-4xl mx-auto px-4 py-10 animate-in fade-in duration-300">
            <AITextPanel />
          </div>
        )}
      </main>

      {/* Footer */}
      <footer className="py-6 border-t border-white/10 text-center text-xs text-slate-500 bg-navy-950/80 backdrop-blur-sm">
        <div className="max-w-4xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="font-bold text-slate-300 font-mono tracking-wider">TRUSTLENS</span>
            <span className="text-slate-600">/</span>
            <span className="text-slate-400">Explainable Misinformation & Source Provenance Platform</span>
          </div>
          <div className="text-slate-500 font-mono">
            Explainable, evidence-backed scoring
          </div>
        </div>
      </footer>
    </div>
  );
}
