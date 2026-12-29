/**
 * TRUSTLENS API Client
 * Connects to the FastAPI backend or fetches local mock demo files.
 */

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000';

/**
 * Call the master /investigate pipeline endpoint
 * @param {string} text - Raw input text to investigate
 * @returns {Promise<object>} Complete InvestigateResponse
 */
export async function investigateText(text) {
  const url = `${API_BASE_URL.replace(/\/$/, '')}/investigate`;
  
  let response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ text }),
    });
  } catch (networkErr) {
    throw new Error(
      `Failed to connect to backend at ${url}. Please ensure the FastAPI server is running (e.g. uvicorn backend.main:app --reload). Error: ${networkErr.message}`
    );
  }

  if (!response.ok) {
    let errorDetail = `HTTP ${response.status} ${response.statusText}`;
    try {
      const errorJson = await response.json();
      if (errorJson.detail) {
        errorDetail = typeof errorJson.detail === 'string' 
          ? errorJson.detail 
          : JSON.stringify(errorJson.detail);
      }
    } catch {
      // response wasn't JSON
    }
    throw new Error(`API investigation error (${errorDetail})`);
  }

  const data = await response.json();
  validateInvestigationData(data, 'API response');
  return data;
}

/**
 * Extract article content and publisher credibility from a web URL
 * @param {string} url - Target webpage URL
 * @returns {Promise<object>} UrlExtractResponse object
 */
export async function extractUrl(url) {
  const endpoint = `${API_BASE_URL.replace(/\/$/, '')}/url/extract`;

  let response;
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ url }),
    });
  } catch (networkErr) {
    throw new Error(
      `Failed to connect to backend at ${endpoint}. Please ensure the server is running. Error: ${networkErr.message}`
    );
  }

  if (!response.ok) {
    let errorDetail = `HTTP ${response.status} ${response.statusText}`;
    try {
      const errorJson = await response.json();
      if (errorJson.detail) {
        errorDetail = typeof errorJson.detail === 'string'
          ? errorJson.detail
          : JSON.stringify(errorJson.detail);
      }
    } catch {
      // response body was not JSON
    }
    throw new Error(errorDetail);
  }

  return await response.json();
}

/**
 * Analyze an uploaded image for OCR text and forensic metadata
 * @param {File|Blob} file - Image file object
 * @returns {Promise<object>} ImageAnalyzeResponse object
 */
export async function analyzeImage(file) {
  const endpoint = `${API_BASE_URL.replace(/\/$/, '')}/image/analyze`;
  const formData = new FormData();
  formData.append('file', file);

  let response;
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      body: formData,
    });
  } catch (networkErr) {
    throw new Error(
      `Failed to connect to backend at ${endpoint}. Please ensure the server is running. Error: ${networkErr.message}`
    );
  }

  if (!response.ok) {
    let errorDetail = `HTTP ${response.status} ${response.statusText}`;
    try {
      const errorJson = await response.json();
      if (errorJson.detail) {
        errorDetail = typeof errorJson.detail === 'string'
          ? errorJson.detail
          : JSON.stringify(errorJson.detail);
      }
    } catch {
      // response body was not JSON
    }
    throw new Error(errorDetail);
  }

  return await response.json();
}

/**
 * Analyze claim mutation between an original and circulating version
 * @param {string} originalText - Baseline/earlier statement
 * @param {string} mutatedText - Later/circulating statement
 * @returns {Promise<object>} MutationResponse object
 */
export async function analyzeMutation(originalText, mutatedText) {
  const endpoint = `${API_BASE_URL.replace(/\/$/, '')}/claims/mutation`;

  let response;
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        original_text: originalText,
        mutated_text: mutatedText,
      }),
    });
  } catch (networkErr) {
    throw new Error(
      `Failed to connect to backend at ${endpoint}. Please ensure the server is running. Error: ${networkErr.message}`
    );
  }

  if (!response.ok) {
    let errorDetail = `HTTP ${response.status} ${response.statusText}`;
    try {
      const errorJson = await response.json();
      if (errorJson.detail) {
        errorDetail = typeof errorJson.detail === 'string'
          ? errorJson.detail
          : JSON.stringify(errorJson.detail);
      }
    } catch {
      // response body was not JSON
    }
    throw new Error(errorDetail);
  }

  return await response.json();
}

/**
 * Analyze text for stylistic heuristics associated with AI-generated text
 * @param {string} text - Raw input text to evaluate
 * @returns {Promise<object>} AITextResponse object
 */
export async function analyzeAITextIndicators(text) {
  const endpoint = `${API_BASE_URL.replace(/\/$/, '')}/text/ai-indicators`;

  let response;
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ text }),
    });
  } catch (networkErr) {
    throw new Error(
      `Failed to connect to backend at ${endpoint}. Please ensure the server is running. Error: ${networkErr.message}`
    );
  }

  if (!response.ok) {
    let errorDetail = `HTTP ${response.status} ${response.statusText}`;
    try {
      const errorJson = await response.json();
      if (errorJson.detail) {
        errorDetail = typeof errorJson.detail === 'string'
          ? errorJson.detail
          : JSON.stringify(errorJson.detail);
      }
    } catch {
      // response body was not JSON
    }
    throw new Error(errorDetail);
  }

  return await response.json();
}


/**
 * Load mock demo data from frontend/public/ (demo_false.json or demo_true.json)
 * @param {string} filename - 'demo_false.json' or 'demo_true.json'
 * @returns {Promise<object>}
 */
export async function loadDemoFile(filename) {
  const targetUrl = `/${filename.replace(/^\//, '')}`;

  let response;
  try {
    response = await fetch(targetUrl);
  } catch (networkErr) {
    throw new Error(
      `Could not fetch demo file "${targetUrl}". Network error: ${networkErr.message}`
    );
  }

  if (!response.ok) {
    throw new Error(
      `Demo file "${targetUrl}" could not be found (HTTP ${response.status} ${response.statusText}). ` +
      `Please ensure "${filename}" is placed directly inside frontend/public/.`
    );
  }

  let data;
  try {
    data = await response.json();
  } catch (parseErr) {
    throw new Error(
      `Demo file "${targetUrl}" is not valid JSON. Parse error: ${parseErr.message}`
    );
  }

  validateInvestigationData(data, `Demo file "${targetUrl}"`);
  return data;
}

/**
 * Validate that the investigation response contains all 5 required schema sections
 */
function validateInvestigationData(data, sourceLabel) {
  if (!data || typeof data !== 'object') {
    throw new Error(`${sourceLabel} is malformed: expected a JSON object.`);
  }

  const requiredSections = ['claims', 'evidence', 'sources', 'manipulation', 'trust'];
  const missing = requiredSections.filter((section) => data[section] === undefined || data[section] === null);

  if (missing.length > 0) {
    throw new Error(
      `${sourceLabel} is malformed or missing required keys: [${missing.join(', ')}]. ` +
      `Expected full pipeline shape: { claims, evidence, sources, manipulation, trust }.`
    );
  }
}
