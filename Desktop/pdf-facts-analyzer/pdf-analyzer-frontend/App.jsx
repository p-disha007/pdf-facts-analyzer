import React, { useState, useCallback } from 'react';
import { ChevronDown, ChevronUp, FileText, Upload, Lightbulb, Loader2 } from 'lucide-react';

// Base API URL for the FastAPI backend
// NOTE: Ensure your Python backend is running on port 8000
const API_BASE_URL = 'http://localhost:8000';

const App = () => {
    const [pdfFile, setPdfFile] = useState(null);
    const [pointers, setPointers] = useState('List all dates\nTotal contract value?\nWho signed the document?');
    const [results, setResults] = useState(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);
    // State to manage the expansion/collapse of individual fact snippets
    const [expandedSnippets, setExpandedSnippets] = useState({});

    const handleFileChange = (event) => {
        const file = event.target.files[0];
        if (file && file.type === 'application/pdf') {
            setPdfFile(file);
            setError(null);
        } else {
            setPdfFile(null);
            setError('Please select a valid PDF file.');
        }
    };

    const handlePointersChange = (event) => {
        setPointers(event.target.value);
    };

    const toggleSnippet = (pointerIndex, resultIndex) => {
        // Use a unique key combining both indices (e.g., "0-2")
        const key = `${pointerIndex}-${resultIndex}`;
        setExpandedSnippets(prev => ({
            ...prev,
            [key]: !prev[key]
        }));
    };

    const handleSubmit = useCallback(async (event) => {
        event.preventDefault();
        
        // 1. Input validation and parsing pointers (one per line)
        const pointerArray = pointers.split('\n').map(p => p.trim()).filter(p => p.length > 0);

        if (!pdfFile || pointerArray.length === 0) {
            setError('Please upload a PDF and enter at least one fact pointer.');
            return;
        }

        setLoading(true);
        setError(null);
        setResults(null);
        setExpandedSnippets({});

        // 2. Prepare Form Data
        const formData = new FormData();
        formData.append('pdf_file', pdfFile);
        // Pointers must be sent as a JSON string for the backend to parse
        formData.append('pointers', JSON.stringify(pointerArray));

        // 3. API Call with Exponential Backoff
        const maxRetries = 3;
        for (let attempt = 0; attempt < maxRetries; attempt++) {
            try {
                const response = await fetch(`${API_BASE_URL}/analyze-pdf`, {
                    method: 'POST',
                    body: formData,
                });

                if (response.status === 500 && attempt < maxRetries - 1) {
                    // Internal Server Error, retry with delay
                    const delay = Math.pow(2, attempt) * 1000;
                    await new Promise(res => setTimeout(res, delay));
                    continue; // Go to next attempt
                }

                if (!response.ok) {
                    const errorData = await response.json().catch(() => ({ detail: 'Unknown API error.' }));
                    throw new Error(errorData.detail || `HTTP error! Status: ${response.status}`);
                }

                const data = await response.json();
                setResults(data.analysis_results);
                break; // Success! Exit loop

            } catch (e) {
                console.error('API Error:', e);
                if (attempt === maxRetries - 1) {
                    // Final attempt failed
                    setError(`Failed to analyze PDF after ${maxRetries} attempts. Check if the backend is running at ${API_BASE_URL}. Error: ${e.message}`);
                }
            }
        }
        setLoading(false);

    }, [pdfFile, pointers]);

    // Component for inputting the fact pointers (questions/instructions)
    const PointersInput = () => (
        <div className="flex flex-col space-y-2">
            <label htmlFor="pointers" className="text-sm font-medium text-gray-700">
                Fact Pointers (one instruction/question per line):
            </label>
            <textarea
                id="pointers"
                value={pointers}
                onChange={handlePointersChange}
                rows="6"
                className="w-full p-3 border border-gray-300 rounded-lg focus:ring-indigo-500 focus:border-indigo-500 shadow-inner transition duration-150 ease-in-out font-mono text-sm"
                placeholder="List all dates\nTotal project budget?\nWho is the vendor?"
            />
        </div>
    );

    // Component for handling the PDF file upload
    const FileUpload = () => (
        <div className="flex flex-col space-y-2">
            <label className="text-sm font-medium text-gray-700">
                Upload PDF Document:
            </label>
            <div className="mt-1 flex justify-center px-6 pt-5 pb-6 border-2 border-gray-300 border-dashed rounded-xl cursor-pointer hover:border-indigo-400 transition duration-150 ease-in-out">
                <input
                    id="file-upload"
                    type="file"
                    className="hidden"
                    accept=".pdf"
                    onChange={handleFileChange}
                />
                <label htmlFor="file-upload" className="text-center cursor-pointer w-full">
                    <Upload className="mx-auto h-8 w-8 text-indigo-400" />
                    {pdfFile ? (
                        <p className="mt-2 text-sm font-medium text-indigo-600 truncate">{pdfFile.name}</p>
                    ) : (
                        <p className="mt-2 text-sm text-gray-600">
                            <span className="font-medium text-indigo-600 hover:text-indigo-500">
                                Click to upload
                            </span>
                             or drag and drop (PDF only)
                        </p>
                    )}
                </label>
            </div>
        </div>
    );
    
    // Component for rendering the fact extraction results
    const ResultDisplay = ({ results }) => (
        <div className="space-y-6">
            <h2 className="text-2xl font-bold text-gray-800 border-b pb-2">Analysis Results</h2>
            
            {results.length === 0 && (
                <div className="text-center p-6 bg-yellow-50 rounded-xl border border-yellow-200">
                    <p className="font-medium text-yellow-800">No pointers were analyzed. Please check your input.</p>
                </div>
            )}

            {results.map((pointerResult, pointerIndex) => (
                <div key={pointerIndex} className="bg-white p-5 rounded-xl shadow-xl border border-gray-100">
                    <div className="flex items-start justify-between">
                        <h3 className="text-lg font-semibold text-indigo-700 flex items-center">
                            <Lightbulb className="w-5 h-5 mr-2 text-indigo-500 flex-shrink-0"/>
                            Pointer: <span className="ml-2 font-mono text-gray-800 overflow-hidden text-ellipsis">{pointerResult.pointer}</span>
                        </h3>
                        <span className={`px-3 py-1 text-xs font-semibold rounded-full flex-shrink-0 ${pointerResult.results.length > 0 ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'}`}>
                            {pointerResult.results.length} Match{pointerResult.results.length !== 1 ? 'es' : ''}
                        </span>
                    </div>

                    <div className="mt-4 space-y-3">
                        {pointerResult.results.length === 0 ? (
                            <p className="text-sm text-gray-500 italic pt-2">No matching facts found for this pointer based on simulated extraction logic.</p>
                        ) : (
                            pointerResult.results.map((fact, resultIndex) => {
                                const isExpanded = expandedSnippets[`${pointerIndex}-${resultIndex}`];
                                return (
                                    <div 
                                        key={resultIndex} 
                                        className="border-l-4 border-indigo-400 pl-4 py-3 bg-indigo-50 rounded-lg transition duration-150 ease-in-out hover:bg-indigo-100"
                                    >
                                        <div className="flex justify-between items-center cursor-pointer" onClick={() => toggleSnippet(pointerIndex, resultIndex)}>
                                            <p className="text-sm font-medium text-gray-800 truncate pr-4">
                                                Page {fact.page_number}: 
                                                <span className="ml-2 text-indigo-600 font-bold">
                                                    "{fact.snippet.substring(0, 60)}..."
                                                </span>
                                            </p>
                                            {isExpanded ? <ChevronUp className="w-4 h-4 text-indigo-600 flex-shrink-0" /> : <ChevronDown className="w-4 h-4 text-indigo-600 flex-shrink-0" />}
                                        </div>

                                        {/* Optional Expandable Context and Metadata */}
                                        {isExpanded && (
                                            <div className="mt-3 p-4 bg-white border border-indigo-200 rounded-lg shadow-md">
                                                <p className="text-xs text-gray-500 mb-2 font-medium uppercase tracking-wider">Extracted Snippet & Context</p>
                                                <pre className="whitespace-pre-wrap text-xs text-gray-700 bg-gray-50 p-3 rounded-md border border-gray-100 overflow-x-auto">
                                                    {fact.snippet}
                                                </pre>
                                                <div className="mt-3 space-y-1">
                                                    <p className="text-xs text-gray-600">
                                                        <span className="font-semibold text-indigo-700">Rationale:</span> {fact.rationale}
                                                    </p>
                                                    <p className="text-xs text-gray-600">
                                                        <span className="font-semibold text-indigo-700">Character Offset:</span> Start {fact.char_offset_start}, End {fact.char_offset_end}
                                                    </p>
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                );
                            })
                        )}
                    </div>
                </div>
            ))}
        </div>
    );

    return (
        <div className="min-h-screen bg-gray-50 font-sans p-4 sm:p-8">
            <script src="https://cdn.tailwindcss.com"></script>
            <header className="mb-8 text-center">
                <h1 className="text-4xl font-extrabold text-gray-900 tracking-tight">
                    PDF Facts Analyzer
                </h1>
                <p className="mt-2 text-lg text-indigo-600">
                    Extract structured data points from documents using questions.
                </p>
            </header>

            <main className="max-w-4xl mx-auto space-y-8">
                <form onSubmit={handleSubmit} className="bg-white p-6 sm:p-8 rounded-xl shadow-2xl space-y-6 border border-indigo-200">
                    <FileUpload />
                    {error && (
                        <div className="p-4 text-sm font-medium text-red-700 bg-red-100 rounded-lg border border-red-300">
                            {error}
                        </div>
                    )}
                    {pdfFile && (
                        <div className="p-3 text-sm text-gray-700 bg-indigo-50 border border-indigo-200 rounded-lg flex items-center">
                            <FileText className="w-4 h-4 mr-2 text-indigo-600 flex-shrink-0" />
                            File ready: <span className="font-semibold ml-1 truncate">{pdfFile.name}</span>
                        </div>
                    )}
                    <PointersInput />
                    <button
                        type="submit"
                        disabled={loading || !pdfFile}
                        className={`w-full py-3 px-4 rounded-xl text-white font-semibold shadow-md transition duration-150 ease-in-out flex items-center justify-center ${
                            loading || !pdfFile
                                ? 'bg-gray-400 cursor-not-allowed'
                                : 'bg-indigo-600 hover:bg-indigo-700 focus:outline-none focus:ring-4 focus:ring-indigo-500 focus:ring-opacity-50'
                        }`}
                    >
                        {loading && <Loader2 className="w-5 h-5 mr-2 animate-spin" />}
                        {loading ? 'Analyzing Document...' : 'Analyze PDF'}
                    </button>
                </form>

                {results && <ResultDisplay results={results} />}

            </main>
        </div>
    );
};

export default App;
