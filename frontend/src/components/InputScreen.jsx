import React, { useState, useEffect, useRef } from 'react';
import {
  Sparkles,
  AlertCircle,
  ShieldAlert,
  FileText,
  ArrowRight,
  ToggleLeft,
  ToggleRight,
  CheckCircle2,
  Link as LinkIcon,
  Globe,
  Loader2,
  Download,
  Image as ImageIcon,
  UploadCloud,
  FileImage,
  Info,
  X,
  Layers,
} from 'lucide-react';
import { extractUrl, analyzeImage } from '../api';

export const SAMPLE_A = "BREAKING: Scientists confirm drinking hot water every morning cures diabetes. The government is hiding this from you! Share before it gets deleted. Dr. Sharma from Harvard says 9 out of 10 patients recovered in 2 weeks.";
export const SAMPLE_B = "The WHO reports that regular physical activity reduces the risk of type 2 diabetes. Studies show that losing 5 to 7 percent of body weight can lower diabetes risk by more than half in high-risk adults.";

export default function InputScreen({
  inputText,
  setInputText,
  demoMode,
  setDemoMode,
  onInvestigate,
  onInvestigateFromUrl,
  onInvestigateFromImage,
  selectedSample,
  setSelectedSample,
  errorMessage,
  onClearError,
}) {
  const [activeTab, setActiveTab] = useState('text'); // 'text' | 'link' | 'image'
  const [urlInput, setUrlInput] = useState('');
  const [isFetching, setIsFetching] = useState(false);
  const [fetchError, setFetchError] = useState(null);
  const [extractedArticle, setExtractedArticle] = useState(null);

  // Image Upload State
  const [selectedImageFile, setSelectedImageFile] = useState(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState(null);
  const [isAnalyzingImage, setIsAnalyzingImage] = useState(false);
  const [imageError, setImageError] = useState(null);
  const [imageAnalysisResult, setImageAnalysisResult] = useState(null);
  const [editedExtractedText, setEditedExtractedText] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef(null);

  // If user switches on Demo Mode while in the Link or Image tab, fall back to Text tab
  useEffect(() => {
    if (demoMode && (activeTab === 'link' || activeTab === 'image')) {
      setActiveTab('text');
    }
  }, [demoMode, activeTab]);

  // Clean up thumbnail blob object URL
  useEffect(() => {
    return () => {
      if (imagePreviewUrl) {
        URL.revokeObjectURL(imagePreviewUrl);
      }
    };
  }, [imagePreviewUrl]);

  const charCount = inputText.length;
  const isOverLimit = charCount > 5000;
  const canSubmitText = inputText.trim().length > 0 && !isOverLimit;

  const handleSelectSample = (sampleText, sampleId) => {
    setInputText(sampleText);
    setSelectedSample(sampleId);
    if (onClearError) onClearError();
  };

  const handleTextChange = (e) => {
    setInputText(e.target.value);
    setSelectedSample(null);
    if (onClearError) onClearError();
  };

  const handleFetchArticle = async () => {
    const trimmed = urlInput.trim();
    if (!trimmed) return;

    setIsFetching(true);
    setFetchError(null);
    setExtractedArticle(null);
    if (onClearError) onClearError();

    try {
      const data = await extractUrl(trimmed);
      setExtractedArticle(data);
    } catch (err) {
      setFetchError(err.message || 'Failed to extract article content.');
    } finally {
      setIsFetching(false);
    }
  };

  const validateAndSetImageFile = (file) => {
    try {
      if (!file) return;
      setImageError(null);

      const allowedTypes = ['image/jpeg', 'image/png', 'image/webp'];
      const allowedExts = ['.jpg', '.jpeg', '.png', '.webp'];
      const fileName = file.name || '';
      const ext = fileName.includes('.') ? '.' + fileName.split('.').pop().toLowerCase() : '';
      const hasValidType = allowedTypes.includes(file.type) || allowedExts.includes(ext);
      const hasValidSize = file.size <= 5 * 1024 * 1024;

      if (!hasValidType) {
        setImageError('Unsupported image format. Please select a .jpg, .jpeg, .png, or .webp image.');
        return;
      }

      if (!hasValidSize) {
        const sizeMb = (file.size / (1024 * 1024)).toFixed(1);
        setImageError(`Image size (${sizeMb} MB) exceeds the 5 MB limit. Please select a smaller image.`);
        return;
      }

      if (imagePreviewUrl) {
        URL.revokeObjectURL(imagePreviewUrl);
      }

      const preview = URL.createObjectURL(file);
      setSelectedImageFile(file);
      setImagePreviewUrl(preview);
      setImageAnalysisResult(null);
      setEditedExtractedText('');
      if (onClearError) onClearError();
    } catch (err) {
      console.error('Error in validateAndSetImageFile:', err);
      setImageError(err.message || 'Failed to process image file.');
    }
  };

  const handleClearSelectedImage = () => {
    if (imagePreviewUrl) {
      URL.revokeObjectURL(imagePreviewUrl);
    }
    setSelectedImageFile(null);
    setImagePreviewUrl(null);
    setImageAnalysisResult(null);
    setEditedExtractedText('');
    setImageError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleReadImage = async () => {
    if (!selectedImageFile) return;

    setIsAnalyzingImage(true);
    setImageError(null);
    setImageAnalysisResult(null);
    if (onClearError) onClearError();

    try {
      const data = await analyzeImage(selectedImageFile);
      setImageAnalysisResult(data);
      setEditedExtractedText(data.extracted_text || '');
    } catch (err) {
      setImageError(err.message || 'Failed to read image content.');
    } finally {
      setIsAnalyzingImage(false);
    }
  };

  // Clipboard paste support (Ctrl+V)
  useEffect(() => {
    if (activeTab !== 'image') return;

    const handlePaste = (e) => {
      try {
        // If user is focused on the editable textarea or an input, allow default text paste
        if (
          e.target?.tagName?.toLowerCase() === 'textarea' ||
          e.target?.tagName?.toLowerCase() === 'input'
        ) {
          const items = e.clipboardData?.items;
          const hasImage = Array.from(items || []).some(
            (item) => item.type && item.type.startsWith('image/')
          );
          if (!hasImage) return;
        }

        if (e.clipboardData && e.clipboardData.items) {
          const items = e.clipboardData.items;
          for (let i = 0; i < items.length; i++) {
            if (items[i].type && items[i].type.startsWith('image/')) {
              const file = items[i].getAsFile();
              if (file) {
                e.preventDefault();
                validateAndSetImageFile(file);
                break;
              }
            }
          }
        }
      } catch (err) {
        console.error('Error handling pasted image:', err);
        setImageError(err.message || 'Failed to process pasted image.');
      }
    };

    window.addEventListener('paste', handlePaste);
    return () => {
      window.removeEventListener('paste', handlePaste);
    };
  }, [activeTab, imagePreviewUrl]);

  const handleFileInputChange = (e) => {
    try {
      const file = e.target.files && e.target.files[0];
      if (file) {
        validateAndSetImageFile(file);
      }
    } catch (err) {
      console.error('Error handling file input change:', err);
      setImageError(err.message || 'Failed to load selected file.');
    } finally {
      if (e.target) {
        e.target.value = '';
      }
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 py-12 md:py-16">
      {/* Hidden file input that always stays mounted */}
      <input
        type="file"
        ref={fileInputRef}
        accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
        onChange={handleFileInputChange}
        className="hidden"
      />

      {/* Header section */}
      <div className="relative text-center space-y-4 mb-10">
        {/* Soft radial glow visual anchor behind TRUSTLENS */}
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-96 sm:w-[32rem] h-56 bg-rose-500/15 blur-[90px] rounded-full pointer-events-none -z-10" />

        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-rose-500/10 border border-rose-500/20 text-rose-400 text-xs font-semibold tracking-wider uppercase font-mono">
          <ShieldAlert className="w-3.5 h-3.5" /> Explainable Trust Intelligence
        </div>
        <h1 className="text-4xl md:text-5xl lg:text-6xl font-extrabold tracking-tight text-white drop-shadow-sm">
          TRUST<span className="text-rose-500">LENS</span>
        </h1>
        <p className="text-slate-400 text-lg md:text-xl max-w-2xl mx-auto font-light leading-relaxed">
          Don't just ask whether information is true. <br className="hidden sm:inline" />
          <span className="text-slate-200 font-medium">Ask why it deserves your trust.</span>
        </p>
      </div>

      {/* Investigation error alert if any */}
      {errorMessage && (
        <div className="mb-8 p-4 rounded-xl bg-rose-950/60 border border-rose-600/40 text-rose-200 flex items-start gap-3 shadow-lg shadow-rose-950/20">
          <AlertCircle className="w-5 h-5 text-rose-400 flex-shrink-0 mt-0.5" />
          <div className="flex-1 text-sm">
            <span className="font-semibold text-rose-300">Investigation Error:</span> {errorMessage}
          </div>
          <button
            type="button"
            onClick={onClearError}
            className="text-xs text-rose-400 hover:text-rose-200 underline font-medium cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Three-tab switch above input: single flex row that never wraps */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-1 sm:gap-2 border-b border-white/10 flex-nowrap overflow-x-auto max-w-full pb-0.5">
          {/* Tab 1: Paste text */}
          <button
            type="button"
            onClick={() => {
              setActiveTab('text');
              setFetchError(null);
              setImageError(null);
            }}
            className={`inline-flex items-center gap-2 px-3 sm:px-4 py-2.5 text-xs font-mono font-semibold uppercase tracking-wider transition-all border-b-2 whitespace-nowrap cursor-pointer ${
              activeTab === 'text'
                ? 'border-rose-500 text-white'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <FileText className="w-3.5 h-3.5 text-rose-500/90" />
            <span>Paste text</span>
          </button>

          {/* Tab 2: Paste link with hover tooltip */}
          <div className="relative group">
            <button
              type="button"
              disabled={demoMode}
              onClick={() => {
                if (!demoMode) {
                  setActiveTab('link');
                  setImageError(null);
                  if (onClearError) onClearError();
                }
              }}
              className={`inline-flex items-center gap-2 px-3 sm:px-4 py-2.5 text-xs font-mono font-semibold uppercase tracking-wider transition-all border-b-2 whitespace-nowrap ${
                demoMode
                  ? 'border-transparent text-slate-500 cursor-not-allowed opacity-60'
                  : activeTab === 'link'
                  ? 'border-rose-500 text-white cursor-pointer'
                  : 'border-transparent text-slate-400 hover:text-slate-200 cursor-pointer'
              }`}
              title={demoMode ? "Link fetching needs live mode." : "Analyze article from a web link"}
            >
              <LinkIcon className="w-3.5 h-3.5 text-rose-500/90" />
              <span>Paste link</span>
            </button>
            {demoMode && (
              <div className="opacity-0 group-hover:opacity-100 transition-opacity duration-150 pointer-events-none absolute -bottom-8 left-1/2 -translate-x-1/2 whitespace-nowrap z-30 text-[10px] font-mono px-2.5 py-1 rounded bg-navy-950 text-amber-300 border border-amber-500/40 shadow-xl shadow-black/80">
                Link fetching needs live mode.
              </div>
            )}
          </div>

          {/* Tab 3: Upload image with hover tooltip */}
          <div className="relative group">
            <button
              type="button"
              disabled={demoMode}
              onClick={() => {
                if (!demoMode) {
                  setActiveTab('image');
                  setFetchError(null);
                  if (onClearError) onClearError();
                }
              }}
              className={`inline-flex items-center gap-2 px-3 sm:px-4 py-2.5 text-xs font-mono font-semibold uppercase tracking-wider transition-all border-b-2 whitespace-nowrap ${
                demoMode
                  ? 'border-transparent text-slate-500 cursor-not-allowed opacity-60'
                  : activeTab === 'image'
                  ? 'border-rose-500 text-white cursor-pointer'
                  : 'border-transparent text-slate-400 hover:text-slate-200 cursor-pointer'
              }`}
              title={demoMode ? "Image upload needs live mode." : "Upload an image or screenshot to extract and fact-check text"}
            >
              <ImageIcon className="w-3.5 h-3.5 text-rose-500/90" />
              <span>Upload image</span>
            </button>
            {demoMode && (
              <div className="opacity-0 group-hover:opacity-100 transition-opacity duration-150 pointer-events-none absolute -bottom-8 left-1/2 -translate-x-1/2 whitespace-nowrap z-30 text-[10px] font-mono px-2.5 py-1 rounded bg-navy-950 text-amber-300 border border-amber-500/40 shadow-xl shadow-black/80">
                Image upload needs live mode.
              </div>
            )}
          </div>
        </div>

        {/* Demo mode toggle switch */}
        <div className="flex items-center gap-2.5 self-end sm:self-auto flex-shrink-0">
          <label
            htmlFor="demo-toggle"
            className="text-xs font-medium text-slate-300 cursor-pointer flex items-center gap-1.5 select-none"
          >
            <span>Demo Mode</span>
            {demoMode ? (
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30">
                Offline Mock
              </span>
            ) : (
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-navy-800 text-slate-400 border border-navy-700">
                Live API
              </span>
            )}
          </label>
          <button
            id="demo-toggle"
            type="button"
            onClick={() => setDemoMode(!demoMode)}
            className="text-slate-400 hover:text-white transition-colors focus:outline-none cursor-pointer"
            title={demoMode ? "Switch to Live API calls" : "Switch to offline saved demo JSONs"}
          >
            {demoMode ? (
              <ToggleRight className="w-6 h-6 text-amber-400" />
            ) : (
              <ToggleLeft className="w-6 h-6 text-slate-500" />
            )}
          </button>
        </div>
      </div>

      {/* Main Card Container */}
      <div className="bg-navy-900/95 rounded-xl border border-white/10 p-6 md:p-8 shadow-2xl backdrop-blur-sm hud-card">
        {/* TAB 1: PASTE TEXT */}
        {activeTab === 'text' && (
          <div>
            {/* Top sample buttons */}
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-4 border-b border-white/10">
              <div className="flex items-center gap-2 text-xs font-medium text-slate-400 flex-wrap">
                <FileText className="w-4 h-4 text-slate-500" />
                <span className="font-mono uppercase text-[11px] tracking-wider text-slate-400">Try sample statement:</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleSelectSample(SAMPLE_A, 'A')}
                    className={`px-3 py-1 rounded text-[11px] font-mono font-semibold tracking-wide transition-all cursor-pointer ${
                      selectedSample === 'A'
                        ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                        : 'bg-navy-800 text-slate-300 hover:bg-navy-750 hover:text-white border border-navy-700'
                    }`}
                  >
                    Sample A (Viral Myth)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSelectSample(SAMPLE_B, 'B')}
                    className={`px-3 py-1 rounded text-[11px] font-mono font-semibold tracking-wide transition-all cursor-pointer ${
                      selectedSample === 'B'
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                        : 'bg-navy-800 text-slate-300 hover:bg-navy-750 hover:text-white border border-navy-700'
                    }`}
                  >
                    Sample B (Verified Fact)
                  </button>
                </div>
              </div>
            </div>

            {/* Textarea */}
            <div className="mt-4 relative">
              <textarea
                rows={7}
                value={inputText}
                onChange={handleTextChange}
                placeholder="Paste an article excerpt, social media post, breaking headline, or health claim to investigate..."
                className="w-full bg-navy-950/90 border border-white/10 rounded-lg p-4 text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-rose-500/50 focus:border-rose-500/70 transition-all resize-y text-base font-normal leading-relaxed"
              />
              <div className="flex justify-between items-center mt-2 px-1 text-xs">
                <span className="text-slate-500">
                  Analyzes claims, independent evidence, source echoing, and manipulation cues.
                </span>
                <span
                  className={`font-mono font-medium ${
                    isOverLimit
                      ? 'text-rose-400 font-bold'
                      : charCount > 4000
                      ? 'text-amber-400'
                      : 'text-slate-500'
                  }`}
                >
                  {charCount.toLocaleString()} / 5,000
                </span>
              </div>
            </div>

            {/* Text Action button */}
            <div className="mt-6 flex flex-col sm:flex-row items-center justify-between gap-4">
              <div className="text-xs text-slate-400 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0" />
                <span>Zero-bias verification: multi-source cross-referencing + echo-filter</span>
              </div>

              <button
                type="button"
                onClick={onInvestigate}
                disabled={!canSubmitText}
                className={`w-full sm:w-auto inline-flex items-center justify-center gap-2.5 px-8 py-3.5 rounded-lg font-semibold text-sm transition-all duration-200 ${
                  canSubmitText
                    ? 'bg-gradient-to-r from-rose-600 to-red-600 text-white hover:from-rose-500 hover:to-red-500 hud-btn-primary active:scale-[0.99] cursor-pointer'
                    : 'bg-navy-800 text-slate-500 border border-navy-750 cursor-not-allowed opacity-60'
                }`}
              >
                <span>Investigate Credibility</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* TAB 2: PASTE LINK */}
        {activeTab === 'link' && (
          <div className="space-y-6">
            <div className="text-xs text-slate-400 pb-2 border-b border-navy-800">
              Enter any news article or blog post URL. TRUSTLENS will extract the article text, evaluate domain authority, and check its factual claims.
            </div>

            {/* URL input and Fetch button */}
            <div className="flex flex-col sm:flex-row items-center gap-3">
              <div className="relative flex-1 w-full">
                <Globe className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="url"
                  value={urlInput}
                  onChange={(e) => {
                    setUrlInput(e.target.value);
                    setFetchError(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleFetchArticle();
                    }
                  }}
                  placeholder="https://example.com/article-url"
                  className="w-full bg-navy-950/90 border border-white/10 rounded-lg pl-10 pr-4 py-3.5 text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-rose-500/50 focus:border-rose-500/70 transition-all text-sm font-normal"
                />
              </div>

              <button
                type="button"
                onClick={handleFetchArticle}
                disabled={isFetching || !urlInput.trim()}
                className={`w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-lg text-sm font-semibold transition-all ${
                  isFetching || !urlInput.trim()
                    ? 'bg-navy-800 text-slate-500 border border-navy-750 cursor-not-allowed opacity-60'
                    : 'bg-rose-600 hover:bg-rose-500 text-white hud-btn-primary cursor-pointer'
                }`}
              >
                {isFetching ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-rose-400" />
                    <span>Fetching article...</span>
                  </>
                ) : (
                  <>
                    <Download className="w-4 h-4 text-rose-400" />
                    <span>Fetch article</span>
                  </>
                )}
              </button>
            </div>

            {/* Fetch error alert if any */}
            {fetchError && (
              <div className="p-4 rounded-lg bg-rose-950/60 border border-rose-600/40 text-rose-200 flex items-start gap-3 shadow-lg">
                <AlertCircle className="w-5 h-5 text-rose-400 flex-shrink-0 mt-0.5" />
                <div className="flex-1 text-sm">
                  <span className="font-semibold text-rose-300">Extraction Error:</span> {fetchError}
                </div>
                <button
                  type="button"
                  onClick={() => setFetchError(null)}
                  className="text-xs text-rose-400 hover:text-rose-200 underline font-medium cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            )}

            {/* Article Preview Card upon successful fetch */}
            {extractedArticle && (
              <div className="p-5 sm:p-6 rounded-lg bg-navy-950/80 border border-white/10 space-y-5 shadow-xl hud-card animate-in fade-in duration-300">
                {/* Title & Domain Header */}
                <div className="space-y-1.5 border-b border-white/10 pb-4">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="inline-flex items-center gap-1.5 text-xs text-slate-400 font-mono">
                      <Globe className="w-3.5 h-3.5 text-slate-500" />
                      {extractedArticle.domain}
                    </span>
                    {extractedArticle.published_date && (
                      <span className="text-[11px] text-slate-500 font-mono">
                        · {extractedArticle.published_date}
                      </span>
                    )}
                  </div>
                  <h3 className="text-base sm:text-lg font-bold text-white leading-snug">
                    {extractedArticle.title}
                  </h3>
                </div>

                {/* Source type badge, Credibility Bar, and Reason */}
                <div className="p-4 rounded-lg bg-navy-900/80 border border-white/10 space-y-2.5">
                  <div className="flex items-center justify-between gap-3 flex-wrap">
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-slate-400 font-mono uppercase tracking-wider text-[11px]">Publisher Credibility:</span>
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded text-xs font-mono font-semibold bg-navy-800 border border-white/10 text-slate-200 capitalize">
                        {extractedArticle.source_type?.replace(/_/g, ' ')}
                      </span>
                    </div>
                    <span className="text-xs font-mono font-bold text-slate-200">
                      {Math.round((extractedArticle.credibility_score || 0) * 100)}%
                    </span>
                  </div>

                  {/* Credibility bar */}
                  <div className="w-full h-2 bg-navy-950 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${
                        extractedArticle.credibility_score >= 0.7
                          ? 'bg-emerald-500'
                          : extractedArticle.credibility_score >= 0.4
                          ? 'bg-amber-500'
                          : 'bg-rose-500'
                      }`}
                      style={{
                        width: `${Math.min(100, Math.max(0, (extractedArticle.credibility_score || 0) * 100))}%`,
                      }}
                    />
                  </div>

                  <p className="text-xs text-slate-400 leading-relaxed">
                    {extractedArticle.credibility_reason}
                  </p>
                </div>

                {/* Text Excerpt (first ~300 chars) */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs text-slate-400 font-medium flex-wrap gap-2">
                    <span className="font-mono uppercase text-[11px] tracking-wider">Article Excerpt (first 300 characters):</span>
                    {extractedArticle.truncated && (
                      <span className="text-amber-400 text-[11px] font-mono font-medium bg-amber-500/10 border border-amber-500/20 px-2 py-0.5 rounded">
                        Text shortened to 5000 characters
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-300 font-mono bg-navy-900/60 p-3.5 rounded-lg border border-navy-800 leading-relaxed">
                    {extractedArticle.text.slice(0, 300)}
                    {extractedArticle.text.length > 300 ? '...' : ''}
                  </p>
                </div>

                {/* Investigate this article button */}
                <div className="pt-2 flex flex-col sm:flex-row items-center justify-between gap-4">
                  <div className="text-xs text-slate-400 flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0" />
                    <span>Extracted text will be analyzed across Claim DNA, Evidence, and Manipulation</span>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      if (onInvestigateFromUrl) {
                        onInvestigateFromUrl(extractedArticle);
                      }
                    }}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 px-8 py-3.5 rounded-lg font-semibold text-sm transition-all duration-200 bg-gradient-to-r from-rose-600 to-red-600 text-white hover:from-rose-500 hover:to-red-500 hud-btn-primary active:scale-[0.99] cursor-pointer"
                  >
                    <span>Investigate this article</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 3: UPLOAD IMAGE */}
        {activeTab === 'image' && (
          <div className="space-y-6">
            <div className="text-xs text-slate-400 pb-2 border-b border-navy-800">
              Upload a news screenshot, infographic, or social media image. TRUSTLENS inspects image metadata and reads the text for claim verification.
            </div>

            {/* Drop Zone when no file is selected yet */}
            {!selectedImageFile && (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]) {
                    validateAndSetImageFile(e.dataTransfer.files[0]);
                  }
                }}
                className={`p-8 border-2 border-dashed rounded-xl flex flex-col items-center justify-center gap-3 transition-all ${
                  isDragging
                    ? 'border-rose-500 bg-rose-500/10 scale-[0.99]'
                    : 'border-white/15 bg-navy-950/80'
                }`}
              >
                <div className="p-3.5 rounded-full bg-navy-900 border border-white/10 text-rose-400">
                  <UploadCloud className="w-8 h-8" />
                </div>
                <div className="text-center space-y-1">
                  <p className="text-sm font-semibold text-white">
                    Drag and drop an image here, or{' '}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        fileInputRef.current?.click();
                      }}
                      className="text-rose-400 underline hover:text-rose-300 font-semibold cursor-pointer inline focus:outline-none"
                    >
                      browse files
                    </button>
                  </p>
                  <p className="text-xs text-slate-400">
                    Supports JPEG, PNG, WEBP up to 5 MB. You can also paste directly from clipboard (Ctrl+V).
                  </p>
                </div>
              </div>
            )}

            {/* Selected File Card & Read Action */}
            {selectedImageFile && !imageAnalysisResult && (
              <div className="p-5 rounded-lg bg-navy-950/90 border border-white/10 space-y-4 hud-card">
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                  <div className="flex items-center gap-4">
                    {imagePreviewUrl && (
                      <img
                        src={imagePreviewUrl}
                        alt="Upload preview"
                        className="w-20 h-20 object-cover rounded-lg border border-white/10 bg-navy-900 shadow-md flex-shrink-0"
                      />
                    )}
                    <div className="space-y-1">
                      <div className="text-sm font-medium text-white break-all">
                        {selectedImageFile.name || 'Pasted Image'}
                      </div>
                      <div className="text-xs text-slate-400 font-mono">
                        {(selectedImageFile.size / 1024).toFixed(0)} KB · {selectedImageFile.type || 'image'}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 self-end sm:self-center">
                    <button
                      type="button"
                      onClick={handleClearSelectedImage}
                      disabled={isAnalyzingImage}
                      className="px-3.5 py-2 rounded-lg bg-navy-900 hover:bg-navy-850 text-slate-400 hover:text-slate-200 border border-white/10 text-xs font-mono font-semibold uppercase tracking-wider transition-all cursor-pointer"
                    >
                      Change image
                    </button>

                    <button
                      type="button"
                      onClick={handleReadImage}
                      disabled={isAnalyzingImage}
                      className={`inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-lg text-xs font-semibold transition-all ${
                        isAnalyzingImage
                          ? 'bg-navy-800 text-slate-500 border border-navy-750 cursor-not-allowed'
                          : 'bg-gradient-to-r from-rose-600 to-red-600 text-white hover:from-rose-500 hover:to-red-500 hud-btn-primary cursor-pointer'
                      }`}
                    >
                      {isAnalyzingImage ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin text-rose-300" />
                          <span>Reading image...</span>
                        </>
                      ) : (
                        <>
                          <ImageIcon className="w-4 h-4" />
                          <span>Read image</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Image Error Alert if any */}
            {imageError && (
              <div className="p-4 rounded-xl bg-rose-950/60 border border-rose-600/40 text-rose-200 flex items-start gap-3 shadow-lg">
                <AlertCircle className="w-5 h-5 text-rose-400 flex-shrink-0 mt-0.5" />
                <div className="flex-1 text-sm">
                  <span className="font-semibold text-rose-300">Image Error:</span> {imageError}
                </div>
                <button
                  type="button"
                  onClick={() => setImageError(null)}
                  className="text-xs text-rose-400 hover:text-rose-200 underline font-medium cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            )}

            {/* OCR Result Card */}
            {imageAnalysisResult && (
              <div className="p-5 sm:p-6 rounded-lg bg-navy-950/80 border border-white/10 space-y-6 shadow-xl hud-card animate-in fade-in duration-300">
                {/* Header: Thumbnail & AI Description */}
                <div className="flex flex-col sm:flex-row items-start gap-4 pb-4 border-b border-white/10">
                  {imagePreviewUrl && (
                    <img
                      src={imagePreviewUrl}
                      alt="Thumbnail"
                      className="w-24 h-24 object-contain rounded-lg border border-white/10 bg-navy-900 shadow-md flex-shrink-0"
                    />
                  )}
                  <div className="space-y-2 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded text-xs font-mono font-semibold uppercase tracking-wider bg-navy-800 border border-white/10 text-slate-300">
                        <ImageIcon className="w-3.5 h-3.5 text-rose-400" />
                        <span>Image Analysis</span>
                      </div>
                      <button
                        type="button"
                        onClick={handleClearSelectedImage}
                        className="text-xs text-slate-400 hover:text-slate-200 underline font-mono cursor-pointer"
                      >
                        Upload another image
                      </button>
                    </div>
                    {imageAnalysisResult.image_description && (
                      <p className="text-sm text-slate-200 leading-relaxed font-medium">
                        {imageAnalysisResult.image_description}
                      </p>
                    )}
                    {/* Flags as info chips */}
                    {imageAnalysisResult.flags && imageAnalysisResult.flags.length > 0 && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {imageAnalysisResult.flags.map((flag, idx) => (
                          <span
                            key={idx}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-mono font-medium bg-amber-500/10 text-amber-300 border border-amber-500/30"
                          >
                            <Info className="w-3 h-3 text-amber-400 flex-shrink-0" />
                            <span>{flag}</span>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Metadata Compact Table */}
                <div className="p-4 rounded-lg bg-navy-900/80 border border-white/10 space-y-2">
                  <div className="text-xs font-mono font-semibold text-slate-400 uppercase tracking-wider">
                    Image File Metadata
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs pt-1">
                    <div className="space-y-0.5">
                      <span className="text-slate-500 block text-[11px] font-mono uppercase">Camera:</span>
                      <span className="text-slate-200 font-medium font-mono text-[11px]">
                        {[imageAnalysisResult.metadata?.camera_make, imageAnalysisResult.metadata?.camera_model].filter(Boolean).join(' ') || 'None detected'}
                      </span>
                    </div>
                    <div className="space-y-0.5">
                      <span className="text-slate-500 block text-[11px] font-mono uppercase">Software:</span>
                      <span className="text-slate-200 font-medium font-mono text-[11px]">
                        {imageAnalysisResult.metadata?.software || 'None detected'}
                      </span>
                    </div>
                    <div className="space-y-0.5">
                      <span className="text-slate-500 block text-[11px] font-mono uppercase">Date taken:</span>
                      <span className="text-slate-200 font-medium font-mono text-[11px]">
                        {imageAnalysisResult.metadata?.date_taken || 'None detected'}
                      </span>
                    </div>
                    <div className="space-y-0.5">
                      <span className="text-slate-500 block text-[11px] font-mono uppercase">Dimensions:</span>
                      <span className="text-slate-200 font-medium font-mono text-[11px]">
                        {imageAnalysisResult.metadata?.width || 0} × {imageAnalysisResult.metadata?.height || 0} px
                      </span>
                    </div>
                    <div className="space-y-0.5">
                      <span className="text-slate-500 block text-[11px] font-mono uppercase">Format:</span>
                      <span className="text-slate-200 font-medium font-mono text-[11px]">
                        {imageAnalysisResult.metadata?.format || 'Unknown'}
                      </span>
                    </div>
                    <div className="space-y-0.5">
                      <span className="text-slate-500 block text-[11px] font-mono uppercase">Location data present:</span>
                      <span className={`font-mono text-[11px] font-semibold capitalize ${imageAnalysisResult.metadata?.gps_present ? 'text-amber-400' : 'text-slate-300'}`}>
                        {imageAnalysisResult.metadata?.gps_present ? 'yes' : 'no'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Error Level Analysis (ELA) Compression Forensics */}
                {imageAnalysisResult.forensics && (
                  <div className="p-4 sm:p-5 rounded-lg bg-navy-900/80 border border-white/10 space-y-3 hud-card">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-white/10 pb-3">
                      <div className="flex items-center gap-2">
                        <Layers className="w-3.5 h-3.5 text-rose-400" />
                        <span className="text-xs font-mono font-semibold text-slate-300 uppercase tracking-wider">
                          Error Level Analysis (ELA) Forensics
                        </span>
                      </div>

                      {/* Verdict Badge */}
                      <div>
                        {imageAnalysisResult.forensics.verdict === 'no_strong_anomaly' && (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-mono font-semibold uppercase tracking-wider bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                            No Strong Anomaly
                          </span>
                        )}
                        {imageAnalysisResult.forensics.verdict === 'localized_anomaly_detected' && (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-mono font-semibold uppercase tracking-wider bg-amber-500/10 text-amber-400 border border-amber-500/30">
                            <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                            Localized Anomaly Detected
                          </span>
                        )}
                        {(imageAnalysisResult.forensics.verdict === 'inconclusive_format' ||
                          !['no_strong_anomaly', 'localized_anomaly_detected'].includes(imageAnalysisResult.forensics.verdict)) && (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-mono font-semibold uppercase tracking-wider bg-slate-500/10 text-slate-400 border border-slate-500/30">
                            <span className="w-1.5 h-1.5 rounded-full bg-slate-400" />
                            Inconclusive Format
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row items-start gap-4 pt-1">
                      {/* ELA Amplified Error Map Preview */}
                      {imageAnalysisResult.forensics.ela_preview_data_uri && (
                        <div className="flex flex-col items-center gap-1.5 flex-shrink-0">
                          <img
                            src={imageAnalysisResult.forensics.ela_preview_data_uri}
                            alt="Error Level Analysis Map"
                            className="w-24 h-24 sm:w-28 sm:h-28 object-contain rounded-lg border border-white/10 bg-navy-950 shadow-md"
                          />
                          <span className="text-[10px] font-mono uppercase tracking-wider text-slate-500">
                            Amplified Error Map
                          </span>
                        </div>
                      )}

                      <div className="space-y-2.5 flex-1">
                        {/* Hotspot Stat */}
                        <div className="flex items-center gap-2.5 flex-wrap">
                          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-navy-950/80 border border-white/10 text-xs font-mono">
                            <span className="text-slate-500 uppercase text-[10px]">Hotspot Blocks:</span>
                            <span className="font-bold text-white">
                              {typeof imageAnalysisResult.forensics.hotspot_percentage === 'number'
                                ? `${imageAnalysisResult.forensics.hotspot_percentage.toFixed(1)}%`
                                : '0.0%'}
                            </span>
                          </div>

                          {typeof imageAnalysisResult.forensics.mean_error_level === 'number' && (
                            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-navy-950/80 border border-white/10 text-xs font-mono">
                              <span className="text-slate-500 uppercase text-[10px]">Mean Error:</span>
                              <span className="font-bold text-slate-300">
                                {imageAnalysisResult.forensics.mean_error_level.toFixed(1)}
                              </span>
                            </div>
                          )}
                        </div>

                        {/* Explanation Body Text */}
                        {imageAnalysisResult.forensics.explanation && (
                          <p className="text-sm text-slate-200 leading-relaxed font-sans">
                            {imageAnalysisResult.forensics.explanation}
                          </p>
                        )}

                        {/* Limitation Note in Muted/Caption Text */}
                        {imageAnalysisResult.forensics.limitation_note && (
                          <p className="text-xs text-slate-500 leading-relaxed border-t border-white/10 pt-2 font-sans">
                            <span className="font-medium text-slate-400">Forensic note: </span>
                            {imageAnalysisResult.forensics.limitation_note}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {/* Editable Textarea */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs text-slate-400 flex-wrap gap-2">
                    <span className="font-medium text-slate-300">
                      Text read from the image by AI. Check it before investigating.
                    </span>
                    <span className="text-slate-500 font-mono">
                      {editedExtractedText.length.toLocaleString()} characters
                    </span>
                  </div>

                  <textarea
                    rows={5}
                    value={editedExtractedText}
                    onChange={(e) => setEditedExtractedText(e.target.value)}
                    placeholder="No text extracted. You can manually enter text from the image here..."
                    className="w-full bg-navy-950/90 border border-white/10 rounded-lg p-4 text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-rose-500/50 focus:border-rose-500/70 transition-all resize-y text-sm font-normal leading-relaxed"
                  />

                  {/* If has_text is false, friendly explanatory alert */}
                  {!imageAnalysisResult.has_text && (
                    <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs flex items-center gap-2 font-mono">
                      <Info className="w-4 h-4 flex-shrink-0 text-amber-400" />
                      <span>
                        No readable text was detected in this image. You can type or paste the claim in the text box above, or upload another image.
                      </span>
                    </div>
                  )}
                </div>

                {/* Investigate this text button */}
                <div className="pt-2 flex flex-col sm:flex-row items-center justify-between gap-4">
                  <div className="text-xs text-slate-400 flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0" />
                    <span>Edited text will be submitted to the Claim DNA & Evidence pipeline</span>
                  </div>

                  <button
                    type="button"
                    disabled={!imageAnalysisResult.has_text || !editedExtractedText.trim()}
                    onClick={() => {
                      if (onInvestigateFromImage) {
                        onInvestigateFromImage({
                          text: editedExtractedText.trim(),
                          imageInfo: {
                            thumbnail: imagePreviewUrl,
                            description: imageAnalysisResult.image_description,
                            flags: imageAnalysisResult.flags || [],
                            metadata: imageAnalysisResult.metadata || {},
                            forensics: imageAnalysisResult.forensics,
                          },
                        });
                      }
                    }}
                    className={`w-full sm:w-auto inline-flex items-center justify-center gap-2.5 px-8 py-3.5 rounded-lg font-semibold text-sm transition-all duration-200 ${
                      !imageAnalysisResult.has_text || !editedExtractedText.trim()
                        ? 'bg-navy-800 text-slate-500 border border-navy-750 cursor-not-allowed opacity-60'
                        : 'bg-gradient-to-r from-rose-600 to-red-600 text-white hover:from-rose-500 hover:to-red-500 hud-btn-primary active:scale-[0.99] cursor-pointer'
                    }`}
                  >
                    <span>Investigate this text</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Feature summary pills */}
      <div className="mt-12 grid grid-cols-1 sm:grid-cols-3 gap-4 text-center">
        <div className="p-4 rounded-lg bg-navy-900/60 border border-white/10 hud-card">
          <div className="text-rose-400 font-mono font-semibold text-xs uppercase tracking-wider mb-1">Claim DNA Extraction</div>
          <p className="text-xs text-slate-400">Breaks inputs into atomic, checkworthy test statements.</p>
        </div>
        <div className="p-4 rounded-lg bg-navy-900/60 border border-white/10 hud-card">
          <div className="text-amber-400 font-mono font-semibold text-xs uppercase tracking-wider mb-1">Echo-Chamber Shield</div>
          <p className="text-xs text-slate-400">Clusters syndication networks to prevent false corroboration.</p>
        </div>
        <div className="p-4 rounded-lg bg-navy-900/60 border border-white/10 hud-card">
          <div className="text-emerald-400 font-mono font-semibold text-xs uppercase tracking-wider mb-1">Explainable Trust Engine</div>
          <p className="text-xs text-slate-400">Transparent scoring formula: every point is traceable to evidence.</p>
        </div>
      </div>
    </div>
  );
}
