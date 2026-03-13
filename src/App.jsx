import React, { useState, useEffect, useMemo } from 'react';
import { 
  AlertCircle, FileText, Upload, Save, Trash2, Plus, Merge, 
  Download, Check, X, Database, ChevronRight, Loader2, 
  File as FileIcon, Users, User, Share2, Shuffle, Settings, 
  Globe, Folder, FolderOpen, ArrowLeft, Lightbulb, Zap, Search
} from 'lucide-react';

// --- Gemini API Configuration ---
// Canvas environment automatically injects the key when it's an empty string.
const apiKey = ""; 
const GEMINI_MODEL = "AIzaSyCPZQ709WTP7GbWUW6bIKWHtq7MUrj1H-w";

// --- Helpers ---
const levenshteinDistance = (a, b) => {
  const matrix = [];
  for (let i = 0; i <= b.length; i++) matrix[i] = [i];
  for (let j = 0; j <= a.length; j++) matrix[0][j] = j;
  for (let i = 1; i <= b.length; i++) {
    for (let j = 1; j <= a.length; j++) {
      if (b.charAt(i - 1) === a.charAt(j - 1)) {
        matrix[i][j] = matrix[i - 1][j - 1];
      } else {
        matrix[i][j] = Math.min(
          matrix[i - 1][j - 1] + 1,
          matrix[i][j - 1] + 1,
          matrix[i - 1][j] + 1
        );
      }
    }
  }
  return matrix[b.length][a.length];
};

// Function for Gemini API call with retry logic
const callGemini = async (prompt, systemInstruction = "", inlineData = null, isJson = false) => {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${apiKey}`;
  
  const contentPart = { text: prompt };
  const parts = inlineData ? [contentPart, { inlineData }] : [contentPart];
  
  const payload = {
    contents: [{ role: "user", parts }],
    safetySettings: [
      { category: "HARM_CATEGORY_HARASSMENT", threshold: "BLOCK_NONE" },
      { category: "HARM_CATEGORY_HATE_SPEECH", threshold: "BLOCK_NONE" },
      { category: "HARM_CATEGORY_SEXUALLY_EXPLICIT", threshold: "BLOCK_NONE" },
      { category: "HARM_CATEGORY_DANGEROUS_CONTENT", threshold: "BLOCK_NONE" }
    ]
  };

  if (systemInstruction) {
      payload.systemInstruction = { parts: [{ text: systemInstruction }] };
  }
  
  if (isJson) {
      payload.generationConfig = { responseMimeType: "application/json" };
  }

  for (let i = 0; i < 5; i++) {
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      
      const data = await response.json();
      
      if (!response.ok) {
          throw new Error(data.error?.message || `HTTP error ${response.status}`);
      }
      
      const candidate = data.candidates?.[0];
      if (!candidate) {
          throw new Error("No candidates returned. Response: " + JSON.stringify(data));
      }
      
      if (candidate.finishReason !== 'STOP' && !candidate.content) {
          throw new Error(`Generation stopped. Reason: ${candidate.finishReason}`);
      }

      return candidate.content?.parts?.[0]?.text;
    } catch (e) {
      if (i === 4) throw e;
    }
    await new Promise(r => setTimeout(r, Math.pow(2, i) * 1000));
  }
};


// --- Components ---
const Button = ({ onClick, children, variant = 'primary', className = '', disabled = false, icon: Icon }) => {
  const baseStyle = "flex items-center justify-center px-4 py-2 rounded-lg font-medium transition-all focus:outline-none focus:ring-2 focus:ring-offset-1 disabled:opacity-50 disabled:cursor-not-allowed text-sm";
  const variants = {
    primary: "bg-blue-600 text-white hover:bg-blue-700 focus:ring-blue-500",
    secondary: "bg-white text-gray-700 border border-gray-300 hover:bg-gray-50 focus:ring-gray-400",
    danger: "bg-red-50 text-red-600 border border-red-200 hover:bg-red-100 focus:ring-red-500",
    ghost: "text-gray-600 hover:bg-gray-100",
    success: "bg-green-600 text-white hover:bg-green-700 focus:ring-green-500"
  };

  return (
    <button onClick={onClick} disabled={disabled} className={`${baseStyle} ${variants[variant]} ${className}`}>
      {Icon && <Icon className="w-4 h-4 mr-2" />}
      {children}
    </button>
  );
};

const Card = ({ children, className = '' }) => (
  <div className={`bg-white rounded-xl border border-gray-200 shadow-sm ${className}`}>
    {children}
  </div>
);

const Badge = ({ children, color = 'blue' }) => {
  const colors = {
    blue: 'bg-blue-100 text-blue-800',
    green: 'bg-green-100 text-green-800',
    purple: 'bg-purple-100 text-purple-800',
    gray: 'bg-gray-100 text-gray-800',
    orange: 'bg-orange-100 text-orange-800'
  };
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${colors[color]}`}>
      {children}
    </span>
  );
};

function ConfirmModal({ isOpen, onClose, onConfirm, title, message }) {
  if (!isOpen) return null;
  return (
    <div className="fixed inset-0 bg-black/50 z-[100] flex items-center justify-center p-4">
      <div className="bg-white rounded-xl max-w-sm w-full p-6 shadow-xl border border-gray-200">
        <h3 className="text-lg font-bold text-gray-900 mb-2">{title}</h3>
        <p className="text-gray-600 mb-6">{message}</p>
        <div className="flex justify-end space-x-3">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="danger" onClick={onConfirm}>Delete</Button>
        </div>
      </div>
    </div>
  );
}

// --- Main App (Local Storage Version) ---
export default function App() {
  // Load initial state from Local Storage
  const [user, setUser] = useState(() => {
    const saved = localStorage.getItem('qb_user');
    return saved ? JSON.parse(saved) : null;
  });
  
  const [banks, setBanks] = useState(() => {
    const saved = localStorage.getItem('qb_banks');
    return saved ? JSON.parse(saved) : [];
  });

  const [view, setView] = useState('dashboard'); 
  const [currentBank, setCurrentBank] = useState(null);
  const [notification, setNotification] = useState(null);
  const [showNameModal, setShowNameModal] = useState(!user);
  
  // Delete Modal State for Banks
  const [bankToDelete, setBankToDelete] = useState(null);

  // Save to Local Storage whenever state changes
  useEffect(() => {
    localStorage.setItem('qb_banks', JSON.stringify(banks));
  }, [banks]);

  useEffect(() => {
    localStorage.setItem('qb_user', JSON.stringify(user));
  }, [user]);

  const showNotification = (message, type = 'success') => {
    setNotification({ message, type });
    setTimeout(() => setNotification(null), 3000); 
  };

  const handleLogin = (name) => {
    const newUser = { uid: 'local-user', displayName: name };
    setUser(newUser);
    setShowNameModal(false);
    showNotification(`Welcome, ${name}!`);
  };

  const createBank = (name, description, program, questions = []) => {
    const newBank = {
        id: Date.now().toString(), // Simple ID generation
        name: name || "Untitled Bank",
        description: description || "",
        program: program || "General",
        questions: questions,
        createdAt: new Date().toISOString(),
        questionCount: questions.length,
        authorId: user?.uid,
        authorName: user?.displayName
    };
    setBanks([newBank, ...banks]);
    showNotification("Bank created successfully");
    return true;
  };

  const updateBank = (bankId, data) => {
    const updatedBanks = banks.map(b => b.id === bankId ? { ...b, ...data, updatedAt: new Date().toISOString() } : b);
    setBanks(updatedBanks);
    if (currentBank && currentBank.id === bankId) {
        setCurrentBank({ ...currentBank, ...data });
    }
    showNotification("Bank saved successfully");
  };

  const confirmDeleteBank = () => {
    if (!bankToDelete) return;
    const updatedBanks = banks.filter(b => b.id !== bankToDelete);
    setBanks(updatedBanks);
    if (currentBank?.id === bankToDelete) {
        setCurrentBank(null);
        setView('dashboard');
    }
    showNotification("Bank deleted");
    setBankToDelete(null);
  };

  return (
    <div className="min-h-screen bg-gray-50 text-slate-800 font-sans">
      <ConfirmModal 
        isOpen={!!bankToDelete}
        onClose={() => setBankToDelete(null)}
        onConfirm={confirmDeleteBank}
        title="Delete Question Bank?"
        message="Are you sure you want to delete this bank?"
      />

      {showNameModal && (
          <div className="fixed inset-0 bg-black/60 z-[100] flex items-center justify-center p-4">
              <div className="bg-white rounded-xl shadow-2xl p-8 max-w-sm w-full text-center">
                  <div className="w-16 h-16 bg-blue-100 rounded-full flex items-center justify-center mx-auto mb-4">
                      <User className="w-8 h-8 text-blue-600" />
                  </div>
                  <h2 className="text-2xl font-bold text-gray-900 mb-2">Welcome!</h2>
                  <p className="text-gray-500 mb-6">Please enter your name to start using the Quiz Builder.</p>
                  <form onSubmit={(e) => { e.preventDefault(); handleLogin(e.target.name.value); }}>
                      <input 
                        name="name" 
                        autoFocus 
                        className="w-full p-3 border border-gray-300 rounded-lg mb-4 focus:ring-2 focus:ring-blue-500 outline-none"
                        placeholder="e.g. Professor Smith" 
                        required 
                      />
                      <Button className="w-full">Get Started</Button>
                  </form>
              </div>
          </div>
      )}

      <header className="bg-white border-b border-gray-200 sticky top-0 z-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center space-x-3 cursor-pointer" onClick={() => setView('dashboard')}>
            <div className="bg-blue-600 p-2 rounded-lg">
              <Database className="w-5 h-5 text-white" />
            </div>
            <div>
                <h1 className="text-xl font-bold text-gray-900">School Quiz Builder</h1>
                <p className="text-xs text-blue-600 font-medium">Local Mode</p>
            </div>
          </div>
          <div className="flex items-center space-x-4">
             {user && (
                 <span className="text-sm bg-gray-100 px-3 py-1 rounded-full text-gray-700 hidden sm:inline-flex items-center font-medium">
                     <User className="w-4 h-4 mr-2 text-gray-500" />
                     {user.displayName || "Anonymous"}
                 </span>
             )}
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {notification && (
          <div className={`fixed top-20 right-4 px-4 py-3 rounded-lg shadow-lg border z-50 flex items-center ${
            notification.type === 'error' ? 'bg-red-50 border-red-200 text-red-700' : 'bg-green-50 border-green-200 text-green-700'
          }`}>
            {notification.type === 'error' ? <AlertCircle className="w-5 h-5 mr-2" /> : <Check className="w-5 h-5 mr-2" />}
            {notification.message}
          </div>
        )}

        {view === 'dashboard' && (
          <Dashboard 
            banks={banks} 
            onCreate={() => setView('importer')} 
            onEdit={(bank) => { setCurrentBank(bank); setView('editor'); }}
            onDelete={setBankToDelete}
            onMerge={() => setView('merge')}
            existingPrograms={[...new Set(banks.map(b => b.program))]}
          />
        )}

        {view === 'importer' && (
          <Importer 
            existingPrograms={[...new Set(banks.map(b => b.program))]}
            onCancel={() => setView('dashboard')} 
            onSave={(bankData) => {
              createBank(bankData.name, bankData.description, bankData.program, bankData.questions);
              setView('dashboard');
            }}
          />
        )}

        {view === 'editor' && currentBank && (
          <BankEditor 
            bank={currentBank} 
            onSave={(updatedQuestions) => updateBank(currentBank.id, { questions: updatedQuestions, questionCount: updatedQuestions.length })}
            onBack={() => { setCurrentBank(null); setView('dashboard'); }}
          />
        )}
        
        {view === 'merge' && (
            <MergeView 
                banks={banks}
                onCancel={() => setView('dashboard')}
                onMerge={(name, selectedBankIds) => {
                    const selectedBanks = banks.filter(b => selectedBankIds.includes(b.id));
                    let allQuestions = [];
                    const program = selectedBanks[0]?.program || "Merged";
                    selectedBanks.forEach(b => {
                        allQuestions = [...allQuestions, ...b.questions];
                    });
                    createBank(name, `Merged from ${selectedBanks.length} banks`, program, allQuestions);
                    setView('dashboard');
                }}
            />
        )}
      </main>
    </div>
  );
}

// --- Sub-Components ---

function Dashboard({ banks, onCreate, onEdit, onDelete, onMerge, existingPrograms }) {
  const [selectedProgram, setSelectedProgram] = useState(null);

  const programs = useMemo(() => {
      const groups = {};
      banks.forEach(bank => {
          const prog = bank.program || "Uncategorized";
          if (!groups[prog]) groups[prog] = [];
          groups[prog].push(bank);
      });
      return groups;
  }, [banks]);

  const programList = Object.keys(programs).sort();

  if (!selectedProgram) {
      return (
        <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                <h2 className="text-2xl font-bold text-gray-900">School Programs</h2>
                <p className="text-gray-500 mt-1">Select a program to view its question banks.</p>
                </div>
                <div className="flex space-x-3">
                    <Button onClick={onCreate} icon={Plus}>New Bank</Button>
                </div>
            </div>

            {banks.length === 0 ? (
                <div className="text-center py-16 bg-white rounded-xl border border-dashed border-gray-300">
                    <div className="bg-gray-50 w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-4">
                        <Folder className="w-8 h-8 text-blue-400" />
                    </div>
                    <h3 className="text-lg font-medium text-gray-900">No programs yet</h3>
                    <p className="text-gray-500 mt-1">Start by creating a question bank.</p>
                    <div className="mt-6">
                        <Button onClick={onCreate} icon={Plus}>Create First Bank</Button>
                    </div>
                </div>
            ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6">
                    {programList.map(progName => (
                        <div 
                            key={progName} 
                            onClick={() => setSelectedProgram(progName)}
                            className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm hover:shadow-md transition-all cursor-pointer group flex flex-col items-center text-center"
                        >
                            <div className="w-16 h-16 bg-blue-50 rounded-full flex items-center justify-center mb-4 group-hover:bg-blue-100 transition-colors">
                                <Folder className="w-8 h-8 text-blue-600" />
                            </div>
                            <h3 className="text-lg font-bold text-gray-900">{progName}</h3>
                            <span className="text-sm text-gray-500 mt-1">{programs[progName].length} Banks</span>
                        </div>
                    ))}
                </div>
            )}
        </div>
      );
  }

  const currentBanks = programs[selectedProgram] || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4">
        <button onClick={() => setSelectedProgram(null)} className="flex items-center text-gray-500 hover:text-gray-900 font-medium w-fit">
            <ArrowLeft className="w-4 h-4 mr-1" /> Back to Programs
        </button>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center space-x-3">
                <div className="bg-blue-100 p-2 rounded-lg">
                    <FolderOpen className="w-6 h-6 text-blue-700" />
                </div>
                <div>
                    <h2 className="text-2xl font-bold text-gray-900">{selectedProgram}</h2>
                    <p className="text-gray-500 text-sm">Containing {currentBanks.length} question banks</p>
                </div>
            </div>
            <div className="flex space-x-3">
                <Button variant="secondary" onClick={onMerge} icon={Merge} disabled={banks.length < 2}>Merge Banks</Button>
                <Button onClick={onCreate} icon={Plus}>New Bank</Button>
            </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {currentBanks.map((bank) => {
             return (
                <Card key={bank.id} className="hover:shadow-md transition-shadow group flex flex-col h-full relative">
                <div className="p-6 flex-1">
                    <div className="flex items-start justify-between">
                    <div className="p-2 rounded-lg bg-gray-50 border border-gray-100">
                        <FileText className="w-6 h-6 text-gray-600" />
                    </div>
                    <div className="opacity-0 group-hover:opacity-100 transition-opacity flex space-x-1">
                        <button onClick={(e) => { e.stopPropagation(); onDelete(bank.id); }} className="text-gray-400 hover:text-red-500 p-1" title="Delete">
                            <Trash2 className="w-4 h-4" />
                        </button>
                    </div>
                    </div>
                    <h3 className="mt-4 text-lg font-semibold text-gray-900 line-clamp-1">{bank.name}</h3>
                    <p className="text-sm text-gray-500 mt-1 line-clamp-2 min-h-[2.5rem]">{bank.description || "No description provided."}</p>
                    <div className="mt-4 flex items-center justify-between">
                        <div className="flex items-center space-x-2">
                            <Badge color="blue">{bank.questionCount || 0} Questions</Badge>
                        </div>
                        {bank.authorName && (
                            <span className="text-[10px] text-gray-400 bg-gray-50 px-2 py-1 rounded">
                                By {bank.authorName}
                            </span>
                        )}
                    </div>
                </div>
                <div className="bg-gray-50 p-4 border-t border-gray-200 rounded-b-xl flex justify-between items-center">
                    <button onClick={() => onEdit(bank)} className="text-sm font-medium text-blue-600 hover:text-blue-800 flex items-center w-full justify-between">
                        Open & Edit
                        <ChevronRight className="w-4 h-4 ml-1" />
                    </button>
                </div>
                </Card>
             );
          })}
        </div>
    </div>
  );
}

function Importer({ onCancel, onSave, existingPrograms }) {
  const [step, setStep] = useState(1);
  const [inputType, setInputType] = useState('text');
  const [rawText, setRawText] = useState('');
  const [fileData, setFileData] = useState(null);
  const [fileType, setFileType] = useState(null);
  const [fileName, setFileName] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [extractedQuestions, setExtractedQuestions] = useState([]);
  
  const [bankName, setBankName] = useState('');
  const [bankDesc, setBankDesc] = useState('');
  const [program, setProgram] = useState('');
  const [isNewProgram, setIsNewProgram] = useState(false);

  const [parseError, setParseError] = useState(null);

  const programs = existingPrograms.filter(p => p && p !== 'Uncategorized').sort();

  const handleParse = async () => {
    if ((inputType === 'text' && !rawText) || (inputType === 'file' && !fileData)) {
        setParseError("Please provide some text or a file.");
        return;
    }
    
    setIsProcessing(true);
    setParseError(null);

    try {
      const promptText = `
        You are a smart quiz parser. 
        Analyze the provided input and extract multiple choice questions.
        The input might be a raw text, an image of a quiz, or a PDF document.
        The input might have questions with 2-5 options. 
        Identify the correct answer. The answer might be marked by an asterisk (*), bolding, highlighting, or an answer key at the end of the text.
        If no answer is explicitly marked, make an educated guess but mark it as 'needs_review'.
        
        Return ONLY a JSON array with objects in this format:
        {
          "question_text": "The question stem",
          "options": ["Option A", "Option B", "Option C", "Option D"],
          "correct_option_index": 0
        }
        Do not include any markdown formatting like \`\`\`json. Just the raw JSON string.
      `;

      let finalPrompt = promptText;
      let inlineData = null;
      
      if (inputType === 'file' && fileData) {
        const base64Data = fileData.split(',')[1];
        if (fileType.startsWith('text/')) {
             const decodedText = atob(base64Data);
             finalPrompt += "\n\nINPUT TEXT FILE CONTENT:\n" + decodedText;
        } else {
             inlineData = { mimeType: fileType, data: base64Data };
        }
      } else {
        finalPrompt += "\n\nINPUT TEXT:\n" + rawText;
      }

      // Use our reliable helper function, enforcing JSON output
      let responseText = await callGemini(finalPrompt, "", inlineData, true);

      if (!responseText) throw new Error("API returned empty response");

      responseText = responseText.replace(/```json/g, '').replace(/```/g, '').trim();

      const questions = JSON.parse(responseText);
      
      if (Array.isArray(questions)) {
          setExtractedQuestions(questions);
          setStep(2);
      } else {
          throw new Error("Invalid JSON format received from AI");
      }

    } catch (err) {
      console.error(err);
      setParseError("Failed to parse questions. Please ensure the input is clear and try again. Error: " + err.message);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleFileUpload = (e) => {
    const file = e.target.files[0];
    if (file) {
      setFileName(file.name);
      setFileType(file.type);
      const reader = new FileReader();
      reader.onloadend = () => setFileData(reader.result);
      reader.readAsDataURL(file); 
    }
  };

  if (step === 2) {
    return (
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold">Review Extracted Questions</h2>
          <Button variant="ghost" onClick={() => setStep(1)}>Back to Input</Button>
        </div>

        <Card className="p-6 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                    <label className="block text-sm font-medium text-gray-700">Bank Name</label>
                    <input 
                        type="text" 
                        className="mt-1 w-full border border-gray-300 rounded-md p-2 focus:ring-blue-500 focus:border-blue-500"
                        placeholder="e.g., Chapter 1: Biology"
                        value={bankName}
                        onChange={(e) => setBankName(e.target.value)}
                    />
                </div>
                 <div>
                    <label className="block text-sm font-medium text-gray-700">Program Folder</label>
                    {!isNewProgram && programs.length > 0 ? (
                        <div className="flex gap-2">
                             <select 
                                className="mt-1 w-full border border-gray-300 rounded-md p-2 focus:ring-blue-500 focus:border-blue-500 bg-white"
                                value={program}
                                onChange={(e) => setProgram(e.target.value)}
                             >
                                <option value="">Select a Program...</option>
                                {programs.map(p => <option key={p} value={p}>{p}</option>)}
                             </select>
                             <button 
                                onClick={() => { setIsNewProgram(true); setProgram(''); }}
                                className="mt-1 p-2 text-blue-600 hover:bg-blue-50 rounded border border-transparent hover:border-blue-100 whitespace-nowrap"
                             >
                                + New
                             </button>
                        </div>
                    ) : (
                        <div className="flex gap-2">
                            <input 
                                type="text" 
                                className="mt-1 w-full border border-gray-300 rounded-md p-2 focus:ring-blue-500 focus:border-blue-500"
                                placeholder="e.g., CNA, Nursing, Math"
                                value={program}
                                onChange={(e) => setProgram(e.target.value)}
                                autoFocus
                            />
                            {programs.length > 0 && (
                                <button 
                                    onClick={() => setIsNewProgram(false)}
                                    className="mt-1 p-2 text-gray-500 hover:bg-gray-100 rounded border border-transparent whitespace-nowrap"
                                >
                                    Cancel
                                </button>
                            )}
                        </div>
                    )}
                </div>
                <div className="md:col-span-2">
                    <label className="block text-sm font-medium text-gray-700">Description (Optional)</label>
                    <input 
                        type="text" 
                        className="mt-1 w-full border border-gray-300 rounded-md p-2 focus:ring-blue-500 focus:border-blue-500"
                        placeholder="Brief description of contents..."
                        value={bankDesc}
                        onChange={(e) => setBankDesc(e.target.value)}
                    />
                </div>
            </div>
        </Card>
        
        <div className="space-y-4">
            {extractedQuestions.map((q, idx) => (
                <div key={idx} className="bg-white p-4 rounded-lg border border-gray-200">
                    <div className="flex justify-between">
                        <span className="font-bold text-gray-400 mr-2">Q{idx+1}</span>
                        <button 
                            className="text-red-500 hover:text-red-700 text-sm"
                            onClick={() => setExtractedQuestions(extractedQuestions.filter((_, i) => i !== idx))}
                        >
                            Remove
                        </button>
                    </div>
                    <textarea 
                        className="w-full mt-2 p-2 border border-gray-200 rounded text-gray-800 font-medium"
                        value={q.question_text}
                        onChange={(e) => {
                            const newQs = [...extractedQuestions];
                            newQs[idx].question_text = e.target.value;
                            setExtractedQuestions(newQs);
                        }}
                    />
                    <div className="mt-3 space-y-2">
                        {q.options.map((opt, optIdx) => (
                            <div key={optIdx} className="flex items-center space-x-2">
                                <input 
                                    type="radio" 
                                    name={`q-${idx}`}
                                    checked={q.correct_option_index === optIdx}
                                    onChange={() => {
                                        const newQs = [...extractedQuestions];
                                        newQs[idx].correct_option_index = optIdx;
                                        setExtractedQuestions(newQs);
                                    }}
                                />
                                <input 
                                    type="text"
                                    className={`flex-1 p-1 border rounded ${q.correct_option_index === optIdx ? 'bg-green-50 border-green-200 text-green-800' : 'border-gray-200'}`}
                                    value={opt}
                                    onChange={(e) => {
                                        const newQs = [...extractedQuestions];
                                        newQs[idx].options[optIdx] = e.target.value;
                                        setExtractedQuestions(newQs);
                                    }}
                                />
                            </div>
                        ))}
                    </div>
                </div>
            ))}
        </div>

        <div className="flex justify-end space-x-3 pt-6">
            <Button variant="secondary" onClick={onCancel}>Cancel</Button>
            <Button 
                onClick={() => onSave({ name: bankName, description: bankDesc, program: program || "General", questions: extractedQuestions })}
                disabled={!bankName || extractedQuestions.length === 0}
                icon={Save}
            >
                Save Bank
            </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto">
      <div className="mb-6">
        <h2 className="text-2xl font-bold text-gray-900">Import Questions</h2>
        <p className="text-gray-500">Extract questions from existing documents or images.</p>
      </div>

      <Card className="p-6">
        <div className="flex space-x-4 mb-6">
          <button 
            onClick={() => setInputType('text')}
            className={`flex-1 py-3 px-4 rounded-lg flex items-center justify-center space-x-2 border transition-all ${inputType === 'text' ? 'bg-blue-50 border-blue-500 text-blue-700' : 'bg-white border-gray-200 hover:bg-gray-50'}`}
          >
            <FileText className="w-5 h-5" />
            <span>Paste Text</span>
          </button>
          <button 
            onClick={() => setInputType('file')}
            className={`flex-1 py-3 px-4 rounded-lg flex items-center justify-center space-x-2 border transition-all ${inputType === 'file' ? 'bg-blue-50 border-blue-500 text-blue-700' : 'bg-white border-gray-200 hover:bg-gray-50'}`}
          >
            <Upload className="w-5 h-5" />
            <span>Upload File</span>
          </button>
        </div>

        {inputType === 'text' ? (
          <div>
            <textarea
              className="w-full h-64 p-4 border border-gray-200 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none font-mono text-sm leading-relaxed"
              placeholder="Paste your quiz text here... &#10;1. What is the capital of France?&#10;a) London&#10;b) Paris&#10;c) Berlin"
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
            ></textarea>
            <p className="text-xs text-gray-500 mt-2">
                Tip: For Word/PDF documents, you can also press Ctrl+A then Ctrl+C in the document, then paste here.
            </p>
          </div>
        ) : (
          <div className="border-2 border-dashed border-gray-300 rounded-lg p-8 text-center hover:bg-gray-50 transition-colors">
            {fileData ? (
                <div className="relative">
                    {fileType && fileType.startsWith('image/') ? (
                         <img src={fileData} alt="Preview" className="max-h-64 mx-auto rounded shadow-sm" />
                    ) : (
                        <div className="flex flex-col items-center py-8">
                            <FileIcon className="w-16 h-16 text-blue-500 mb-2" />
                            <span className="text-gray-900 font-medium text-lg">{fileName}</span>
                            <span className="text-gray-500 text-sm uppercase">{fileType?.split('/')[1] || 'FILE'}</span>
                        </div>
                    )}
                    <button 
                        onClick={() => { setFileData(null); setFileName(''); setFileType(null); }}
                        className="absolute top-2 right-2 bg-white rounded-full p-1 shadow hover:bg-red-50 text-red-500"
                    >
                        <X className="w-4 h-4" />
                    </button>
                </div>
            ) : (
                <label className="cursor-pointer block">
                    <Upload className="w-12 h-12 text-gray-400 mx-auto mb-3" />
                    <span className="text-gray-900 font-medium">Click to upload file</span>
                    <span className="text-gray-500 block text-sm mt-1">PDF, Image (PNG/JPG), or Text file</span>
                     <span className="text-blue-500 block text-xs mt-3 font-medium bg-blue-50 py-1 px-2 rounded-full inline-block">
                        For Word (.docx), please Save as PDF first.
                    </span>
                    <input type="file" className="hidden" accept="image/*,.pdf,.txt" onChange={handleFileUpload} />
                </label>
            )}
          </div>
        )}

        {parseError && (
          <div className="mt-4 p-3 bg-red-50 text-red-700 text-sm rounded-lg flex items-start">
            <AlertCircle className="w-4 h-4 mr-2 mt-0.5 shrink-0" />
            {parseError}
          </div>
        )}

        <div className="mt-6 flex justify-between">
          <Button variant="ghost" onClick={onCancel}>Cancel</Button>
          <Button 
            onClick={handleParse} 
            disabled={isProcessing || (inputType === 'text' && !rawText) || (inputType === 'file' && !fileData)}
            className="w-full sm:w-auto"
          >
            {isProcessing ? (
                <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Analyzing with AI...
                </>
            ) : (
                <>
                    <ExtractIcon className="w-4 h-4 mr-2" />
                    Extract Questions
                </>
            )}
          </Button>
        </div>
      </Card>
    </div>
  );
}

function BankEditor({ bank, onSave, onBack }) {
  const [questions, setQuestions] = useState(bank.questions || []);
  const [hasChanges, setHasChanges] = useState(false);
  const [showExamGen, setShowExamGen] = useState(false);
  const [loadingQuestionIndex, setLoadingQuestionIndex] = useState(null);
  
  // Question Delete State
  const [questionToDelete, setQuestionToDelete] = useState(null);

  const showNotification = (message, type = 'success') => {
    console.log(`[Notification ${type}]: ${message}`);
  };

  const handleUpdateQuestion = (index, field, value) => {
    const updated = [...questions];
    updated[index] = { ...updated[index], [field]: value };
    setQuestions(updated);
    setHasChanges(true);
  };

  const handleUpdateOption = (qIndex, oIndex, value) => {
    const updated = [...questions];
    updated[qIndex].options[oIndex] = value;
    setQuestions(updated);
    setHasChanges(true);
  };
  
  const enhanceQuestion = async (qIndex, complexity) => {
      setLoadingQuestionIndex(qIndex);
      try {
          const currentQuestion = questions[qIndex];
          const correctOption = currentQuestion.options[currentQuestion.correct_option_index];
          const prompt = `Rewrite this question to ${complexity}: "${currentQuestion.question_text}". Correct Answer: "${correctOption}". Return ONLY the new text.`;
          const newText = await callGemini(prompt);
          if (newText) handleUpdateQuestion(qIndex, 'question_text', newText.trim());
      } catch (error) {
          showNotification(`Failed: ${error.message}`, 'error');
      } finally {
          setLoadingQuestionIndex(null);
      }
  };

  const generateExplanation = async (qIndex) => {
      setLoadingQuestionIndex(qIndex);
      try {
          const currentQuestion = questions[qIndex];
          const correctOption = currentQuestion.options[currentQuestion.correct_option_index];
          const prompt = `Explain why "${correctOption}" is the correct answer to "${currentQuestion.question_text}". Keep it under 100 words. Start with "Rationale: ".`;
          const explanation = await callGemini(prompt);
          if (explanation) handleUpdateQuestion(qIndex, 'rationale', explanation.trim());
      } catch (error) {
          showNotification(`Failed: ${error.message}`, 'error');
      } finally {
          setLoadingQuestionIndex(null);
      }
  };

  const confirmDeleteQuestion = () => {
    if (questionToDelete === null) return;
    const updated = questions.filter((_, i) => i !== questionToDelete);
    setQuestions(updated);
    setHasChanges(true);
    setQuestionToDelete(null);
  };

  const downloadTextFormat = (qs, filename) => {
    let content = "";
    qs.forEach((q, i) => {
      content += `${i + 1}. ${q.question_text}\n`;
      q.options.forEach((opt, optIdx) => {
        const marker = optIdx === q.correct_option_index ? "*" : "";
        let letter = String.fromCharCode(97 + optIdx);
        content += `${marker}${letter}) ${opt}\n`;
      });
      content += "\n";
      if (q.rationale) {
          content += `// Rationale: ${q.rationale}\n\n`;
      }
    });

    const blob = new Blob([content], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${filename.replace(/\s+/g, '_')}_Canvas.txt`;
    a.click();
  };

  return (
    <div className="space-y-6">
      <ConfirmModal 
        isOpen={questionToDelete !== null}
        onClose={() => setQuestionToDelete(null)}
        onConfirm={confirmDeleteQuestion}
        title="Delete Question?"
        message="Are you sure you want to remove this question from the bank?"
      />

      {showExamGen && (
          <ExamGeneratorModal 
            questions={questions} 
            bankName={bank.name}
            onClose={() => setShowExamGen(false)} 
            onGenerate={downloadTextFormat}
          />
      )}

      <div className="flex items-center justify-between bg-white p-4 rounded-xl border border-gray-200 shadow-sm sticky top-20 z-10">
        <div className="flex items-center space-x-3">
            <Button variant="ghost" onClick={onBack} className="!p-2"><ChevronRight className="w-5 h-5 rotate-180" /></Button>
            <div>
                <h2 className="text-xl font-bold text-gray-900">{bank.name}</h2>
                <div className="flex items-center space-x-2 text-sm text-gray-500">
                    <span className="bg-gray-100 px-2 py-0.5 rounded text-xs uppercase font-medium">{bank.program}</span>
                    <span>• {questions.length} Questions</span>
                </div>
            </div>
        </div>
        <div className="flex space-x-2">
            <Button variant="secondary" onClick={() => setShowExamGen(true)} icon={Settings}>
                Generate Exam
            </Button>
            <div className="relative group">
                <Button variant="secondary" icon={Download}>Full Export</Button>
                <div className="absolute right-0 mt-2 w-48 bg-white rounded-md shadow-lg border border-gray-100 hidden group-hover:block p-1">
                    <button onClick={() => downloadTextFormat(questions, bank.name)} className="w-full text-left px-4 py-2 text-sm text-gray-700 hover:bg-gray-100 rounded">
                        Canvas Text Format (.txt)
                    </button>
                </div>
            </div>
            {hasChanges && (
                <Button onClick={() => { onSave(questions); setHasChanges(false); }} icon={Save}>
                    Save Changes
                </Button>
            )}
        </div>
      </div>

      <div className="space-y-4">
        {questions.map((q, qIdx) => (
            <div key={qIdx} className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm transition-all hover:shadow-md">
                <div className="flex justify-between items-start mb-4">
                    <div className="bg-gray-100 text-gray-500 font-bold px-3 py-1 rounded text-sm">Q{qIdx + 1}</div>
                    <div className="flex space-x-2">
                            <div className="relative group">
                            <Button 
                                variant="secondary" 
                                className="text-xs !py-1.5"
                                disabled={loadingQuestionIndex === qIdx}
                                icon={Zap}
                            >
                                {loadingQuestionIndex === qIdx ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : 'Enhance'}
                            </Button>
                            <div className="absolute right-0 mt-2 w-48 bg-white rounded-md shadow-lg border border-gray-100 hidden group-hover:block p-1 z-20">
                                <button onClick={() => enhanceQuestion(qIdx, 'make the question easier')} className="w-full text-left px-4 py-2 text-sm text-gray-700 hover:bg-blue-50 rounded">Make Easier</button>
                                <button onClick={() => enhanceQuestion(qIdx, 'make the question harder')} className="w-full text-left px-4 py-2 text-sm text-gray-700 hover:bg-blue-50 rounded">Make Harder</button>
                            </div>
                        </div>
                        <Button 
                            variant="secondary" 
                            className="text-xs !py-1.5"
                            disabled={loadingQuestionIndex === qIdx}
                            icon={Lightbulb}
                            onClick={() => generateExplanation(qIdx)}
                        >
                            {loadingQuestionIndex === qIdx ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : 'Rationale'}
                        </Button>
                        <button 
                            onClick={() => setQuestionToDelete(qIdx)}
                            className="text-gray-400 hover:text-red-500 p-1.5 rounded hover:bg-red-50 transition-colors"
                        >
                            <Trash2 className="w-4 h-4" />
                        </button>
                    </div>
                </div>
                
                <textarea 
                    className="w-full p-3 border border-gray-200 rounded-lg focus:ring-2 focus:ring-blue-100 focus:border-blue-400 transition-all text-gray-800 font-medium"
                    rows={2}
                    value={q.question_text}
                    disabled={loadingQuestionIndex === qIdx}
                    onChange={(e) => handleUpdateQuestion(qIdx, 'question_text', e.target.value)}
                />
                
                {q.rationale && (
                    <div className="mt-3 p-3 bg-yellow-50 border-l-4 border-yellow-500 text-yellow-800 text-sm rounded flex justify-between items-start">
                        <span><span className="font-semibold">Rationale:</span> {q.rationale}</span>
                        <button onClick={() => handleUpdateQuestion(qIdx, 'rationale', '')} className="text-red-400 hover:text-red-600"><X className="w-4 h-4" /></button>
                    </div>
                )}

                <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-3">
                    {q.options.map((opt, optIdx) => (
                        <div 
                            key={optIdx} 
                            className={`flex items-center p-2 rounded border cursor-pointer transition-colors ${q.correct_option_index === optIdx ? 'bg-green-50 border-green-300' : 'bg-white border-gray-200 hover:border-blue-300'}`}
                            onClick={() => handleUpdateQuestion(qIdx, 'correct_option_index', optIdx)}
                        >
                            <div className={`w-5 h-5 rounded-full border flex items-center justify-center mr-3 ${q.correct_option_index === optIdx ? 'border-green-500 bg-green-500 text-white' : 'border-gray-300'}`}>
                                {q.correct_option_index === optIdx && <Check className="w-3 h-3" />}
                            </div>
                            <input 
                                type="text"
                                className="flex-1 bg-transparent border-none focus:ring-0 text-sm"
                                value={opt}
                                disabled={false} // Always editable in local mode
                                onChange={(e) => handleUpdateOption(qIdx, optIdx, e.target.value)}
                                onClick={(e) => e.stopPropagation()} 
                            />
                        </div>
                    ))}
                </div>
            </div>
        ))}
        
        <button 
            onClick={() => {
                setQuestions([...questions, { question_text: "New Question", options: ["Option A", "Option B", "Option C", "Option D"], correct_option_index: 0, rationale: null }]);
                setHasChanges(true);
            }}
            className="w-full py-4 border-2 border-dashed border-gray-300 rounded-xl text-gray-500 font-medium hover:border-blue-400 hover:text-blue-600 hover:bg-blue-50 transition-all flex items-center justify-center"
        >
            <Plus className="w-5 h-5 mr-2" />
            Add Manual Question
        </button>
      </div>
    </div>
  );
}

function ExamGeneratorModal({ questions, bankName, onClose, onGenerate }) {
    const [count, setCount] = useState(Math.min(10, questions.length));
    const [avoidDupes, setAvoidDupes] = useState(true);

    const handleGenerate = () => {
        let pool = [...questions];

        if (avoidDupes) {
            const uniquePool = [];
            pool.forEach(q => {
                const isDupe = uniquePool.some(existing => isDuplicate(existing.question_text, q.question_text));
                if (!isDupe) uniquePool.push(q);
            });
            pool = uniquePool;
        }

        for (let i = pool.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [pool[i], pool[j]] = [pool[j], pool[i]];
        }

        const selected = pool.slice(0, count);
        onGenerate(selected, `${bankName}_Exam_${count}Q`);
        onClose();
    };

    return (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
            <div className="bg-white rounded-xl max-w-md w-full p-6 shadow-xl">
                <div className="flex justify-between items-center mb-6">
                    <h3 className="text-xl font-bold text-gray-900">Generate Exam</h3>
                    <button onClick={onClose} className="text-gray-400 hover:text-gray-600"><X className="w-5 h-5" /></button>
                </div>
                
                <div className="space-y-4">
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Number of Questions</label>
                        <div className="flex items-center space-x-3">
                            <input 
                                type="number" 
                                min="1" 
                                max={questions.length} 
                                value={count} 
                                onChange={(e) => setCount(Math.min(questions.length, Math.max(1, parseInt(e.target.value) || 0)))}
                                className="w-full p-2 border border-gray-300 rounded-lg"
                            />
                            <span className="text-gray-500 text-sm whitespace-nowrap">/ {questions.length} available</span>
                        </div>
                    </div>

                    <div className="flex items-start space-x-3 p-3 bg-blue-50 rounded-lg border border-blue-100">
                        <input 
                            type="checkbox" 
                            id="dedupe" 
                            checked={avoidDupes} 
                            onChange={(e) => setAvoidDupes(e.target.checked)}
                            className="mt-1 h-4 w-4 text-blue-600 rounded border-gray-300 focus:ring-blue-500"
                        />
                        <label htmlFor="dedupe" className="text-sm text-gray-700 cursor-pointer">
                            <span className="font-semibold block text-gray-900">Avoid Duplicate Questions</span>
                            Uses smart text analysis to remove similar questions before selection.
                        </label>
                    </div>

                    <div className="pt-4 flex space-x-3">
                        <Button variant="ghost" onClick={onClose} className="flex-1">Cancel</Button>
                        <Button onClick={handleGenerate} icon={Shuffle} className="flex-1">Generate & Download</Button>
                    </div>
                </div>
            </div>
        </div>
    );
}

function MergeView({ banks, onCancel, onMerge }) {
    const [selected, setSelected] = useState([]);
    const [newName, setNewName] = useState('');

    const toggleSelection = (id) => {
        if (selectedIds.includes(id)) {
            setSelectedIds(selectedIds.filter(sid => sid !== id));
        } else {
            setSelectedIds([...selectedIds, id]);
        }
    };

    return (
        <div className="max-w-3xl mx-auto space-y-6">
            <div className="flex items-center justify-between">
                <h2 className="text-2xl font-bold">Merge Banks</h2>
                <Button variant="ghost" onClick={onCancel}>Cancel</Button>
            </div>

            <Card className="p-6">
                <label className="block text-sm font-medium text-gray-700 mb-2">New Merged Bank Name</label>
                <input 
                    type="text"
                    className="w-full p-2 border border-gray-300 rounded-md mb-6"
                    placeholder="e.g., Final Exam: All Chapters"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                />

                <h3 className="text-sm font-medium text-gray-500 mb-3 uppercase tracking-wider">Select Banks to Merge</h3>
                <div className="space-y-2 max-h-96 overflow-y-auto pr-2">
                    {banks.map(bank => (
                        <div 
                            key={bank.id} 
                            className={`p-4 rounded-lg border cursor-pointer flex items-center justify-between transition-all ${selectedIds.includes(bank.id) ? 'bg-blue-50 border-blue-500' : 'bg-white border-gray-200 hover:border-gray-300'}`}
                            onClick={() => toggleSelection(bank.id)}
                        >
                            <div className="flex items-center">
                                <div className={`w-5 h-5 rounded border mr-4 flex items-center justify-center ${selectedIds.includes(bank.id) ? 'bg-blue-600 border-blue-600' : 'border-gray-300'}`}>
                                    {selectedIds.includes(bank.id) && <Check className="w-3 h-3 text-white" />}
                                
                                </div>
                                <div>
                                    <div className="font-medium text-gray-900">{bank.name}</div>
                                    <div className="text-xs text-gray-500">{bank.questionCount} questions • <span className="uppercase">{bank.program}</span></div>
                                </div>
                            </div>
                        </div>
                    ))}
                </div>

                <div className="mt-6 flex justify-end">
                    <Button 
                        onClick={() => onMerge(newName, selectedIds)} 
                        disabled={!newName || selectedIds.length < 2}
                        icon={Merge}
                    >
                        Merge {selectedIds.length} Banks
                    </Button>
                </div>
            </Card>
        </div>
    );
}

const ExtractIcon = ({ className }) => (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
        <polyline points="14 2 14 8 20 8"></polyline>
        <line x1="16" y1="13" x2="8" y2="13"></line>
        <line x1="16" y1="17" x2="8" y2="17"></line>
        <polyline points="10 9 9 9 8 9"></polyline>
    </svg>
);
