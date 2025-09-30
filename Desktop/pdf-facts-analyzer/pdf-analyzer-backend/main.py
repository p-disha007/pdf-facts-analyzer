import re
import os
import shutil
import uuid
import json
from typing import List, Dict, Any

from fastapi import FastAPI, File, UploadFile, Form, HTTPException
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from pypdf import PdfReader, PdfWriter

# --- Configuration and Initialization ---

app = FastAPI(title="PDF Facts Analyzer API")

# Setup CORS: This allows the React frontend (running on a different origin) to talk to the API.
# NOTE: Ensure this list includes the URL where your frontend is hosted (e.g., http://localhost:3000)
origins = [
    "http://localhost",
    "http://localhost:3000",
    "http://127.0.0.1:3000"
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Directory to store uploaded PDFs temporarily
UPLOAD_DIR = "uploaded_pdfs"
os.makedirs(UPLOAD_DIR, exist_ok=True)

# --- Core Fact Extraction Logic (Simulated) ---

def find_facts_by_pointer(text_by_page: Dict[int, str], pointer: str) -> List[Dict[str, Any]]:
    """
    Simulates fact extraction using keyword and regex matching based on the pointer/question.
    NOTE: In a real project, this function would call a sophisticated NLP model (like an LLM).
    """
    results = []
    pointer_lower = pointer.lower()
    
    # 1. Heuristic: Find dates
    if re.search(r'\bdate\b|\bwhen\b', pointer_lower):
        # Matches common date formats (e.g., 01/01/2024, Jan. 1st, 2024, 2024-01-01)
        date_pattern = r'(\d{1,2}[\/-]\d{1,2}[\/-]\d{2,4}|\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+\d{1,2}(?:st|nd|rd|th)?(?:,\s+\d{4})?)'
        rationale = "Searched for common date formats based on 'date' keyword."
        pattern = date_pattern
        
    # 2. Heuristic: Find currency/contract value
    elif re.search(r'\b(value|amount|cost|total|price|budget)\b', pointer_lower):
        # Matches currency: ($|€|£|USD)\s*\d{1,3}(?:[,\s]?\d{3})*(?:\.\d{2})?
        currency_pattern = r'(\$|€|£|USD|EUR)\s*\d{1,3}(?:[,\s]?\d{3})*(?:\.\d{2})?'
        rationale = "Searched for currency/value patterns based on 'total' or 'value' keywords."
        pattern = currency_pattern

    # 3. Heuristic: Find names/signatures (highly simplified)
    elif re.search(r'\b(sign|who signed|name|vendor|party)\b', pointer_lower):
        # Looks for 2-3 capitalized words (potential names/company names)
        name_pattern = r'([A-Z][a-z]+(?:\s+[A-Z][a-z]+){1,2})'
        rationale = "Searched for capitalized word sequences (potential names or entities)."
        pattern = name_pattern
        
    # 4. Heuristic: General keyword search
    else:
        # Extract main search keywords, ignoring common noise words
        keywords = [word for word in pointer_lower.split() if len(word) > 3 and word not in ['a', 'the', 'is', 'are', 'was', 'were', 'of', 'for', 'in', 'and', 'what', 'who', 'how']]
        
        # Create a simple regex pattern using the keywords
        if keywords:
            search_pattern = r'(' + r'.*?'.join(re.escape(k) for k in keywords) + r')'
            pattern = search_pattern
            rationale = f"General search for keywords: {', '.join(keywords)}"
        else:
             # Fallback if the pointer is too short or generic
            return []


    # Perform the search across all pages
    for page_num, text in text_by_page.items():
        if not text:
            continue
            
        compiled_pattern = re.compile(pattern, re.IGNORECASE | re.DOTALL)
        
        for match in compiled_pattern.finditer(text):
            match_text = match.group(0).strip()
            
            # --- Context Generation ---
            start_index = match.start()
            end_index = match.end()
            
            # Get surrounding context (50 characters before and after the match)
            context_start = max(0, start_index - 50)
            context_end = min(len(text), end_index + 50)
            
            snippet = text[context_start:context_end].strip()
            
            results.append({
                "snippet": snippet,
                "page_number": page_num + 1,  # Convert 0-based index to 1-based page number
                "char_offset_start": start_index,
                "char_offset_end": end_index,
                "rationale": rationale
            })
            
    return results

# --- API Endpoints ---

@app.post("/analyze-pdf")
async def analyze_pdf(pdf_file: UploadFile = File(...), pointers: str = Form(...)):
    """Accepts PDF and JSON array of pointers, extracts facts, and returns structured data."""
    
    if pdf_file.content_type != "application/pdf":
        raise HTTPException(status_code=400, detail="Uploaded file must be a PDF.")

    temp_file_path = os.path.join(UPLOAD_DIR, f"{uuid.uuid4()}.pdf")
    try:
        # 1. Save the temporary file
        with open(temp_file_path, "wb") as buffer:
            shutil.copyfileobj(pdf_file.file, buffer)

        # 2. Extract Text using pypdf
        text_by_page = {}
        pdf_reader = PdfReader(temp_file_path)
        for i, page in enumerate(pdf_reader.pages):
            text_by_page[i] = page.extract_text() or ""

        # 3. Parse Pointers (Pointers come in as a JSON string array from the frontend)
        try:
            pointer_list: List[str] = json.loads(pointers)
            pointer_list = [p.strip() for p in pointer_list if p.strip()]
        except json.JSONDecodeError:
            raise HTTPException(status_code=400, detail="Pointers field is not valid JSON.")
        
        # 4. Analyze Facts for Each Pointer
        final_results = []
        for pointer in pointer_list:
            if not pointer:
                continue
                
            facts = find_facts_by_pointer(text_by_page, pointer)
            final_results.append({
                "pointer": pointer,
                "results": facts
            })

        return JSONResponse(content={"success": True, "analysis_results": final_results})

    except Exception as e:
        print(f"Error during analysis: {e}")
        # Return a generic 500 error if processing fails
        raise HTTPException(status_code=500, detail=f"Internal server error during PDF processing.")
        
    finally:
        # Clean up the temporary file
        if os.path.exists(temp_file_path):
            os.remove(temp_file_path)

# To run this file locally, use the command: uvicorn main:app --reload --port 8000