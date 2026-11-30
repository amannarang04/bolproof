# 🌿 BolProof (जो बोला, वो दर्ज हुआ)

> **Voice-first informal wage agreement recorder for India's informal workforce.**  
> *"Jo bola, woh darj hua" (What was spoken, was recorded).*

---

## 📖 Overview

Informal workers across India—carpenters, painters, daily-wage laborers, domestic staff, and tradespeople—regularly agree on day rates and work schedules verbally. When it comes time for settlement, disputes arise over missed days, partial payments, and forgotten rates.

**BolProof** turns verbal agreements into a clear, shared digital record with:
1. **Voice-First Input**: Speak naturally in Hindi, Hinglish, or English via browser speech recognition or fall back to quick text typing.
2. **Rule-Based Hinglish Extractor**: Deterministic parsing of Hindi number words (`barah`, `bees`, `paanch`, `sau`, `hazaar`), wage phrases (`"800 rupaye roz ke hisaab se"`), and received payments (`"sirf 5 din ka paisa mila"`). If `GEMINI_API_KEY` is present, it uses Gemini with `zod` validation and automatic offline fallback.
3. **Backend-Calculated Math**: Strictly calculates earned wages ($\text{Days} \times \text{Rate}$) and balance ($\text{Earned} - \text{Received}$) on the server.
4. **Voice Readback & Correction**: Reads back the calculation aloud for verbal verification (*"Haan"* or correction *"Nahi, 10 din"*).
5. **Employer Verification Link (`/a/[id]`)**: Send a public verification link via WhatsApp or copy-paste. Employers can **Accept** (*Acknowledged*), **Dispute** (with a reason), or **Correct** the terms.
6. **Append-Only Event Ledger**: Every creation, payment, acceptance, dispute, and correction is immutably logged with timestamps.
7. **Zero-Setup & Zero-Key Required**: Starts cleanly without any `.env` file using a persistent SQLite database.

---

## 🚀 Getting Started

### Method 1: Local Development (Node.js & npm)

**Prerequisites:** Node.js 20+ and npm.

```bash
# 1. Clone repository and navigate to folder
cd bolproof

# 2. Install dependencies
npm install

# 3. Start local development server (no .env required!)
npm run dev
```

Visit [http://localhost:3000](http://localhost:3000) in your browser.

---

### Method 2: Docker & Docker Compose (Production Multi-Stage)

**Prerequisites:** Docker and Docker Compose installed.

```bash
# Build and run the multi-stage container
docker compose up --build
```

The container:
- Listens on `0.0.0.0:3000`.
- Persists data to the named volume `bolproof-data` mounted at `/app/data`.
- Starts without any `.env` file required.

To stop the container:
```bash
docker compose down
```

---

## ⚙️ Configuration & Environment Variables

BolProof works 100% offline with zero keys. An optional `.env` file can be created from `.env.example`:

```bash
cp .env.example .env
```

| Variable | Default | Purpose |
| :--- | :--- | :--- |
| `DATABASE_PATH` | `./data/bolproof.db` | Custom path for SQLite database file. In Docker, defaults to `/app/data/bolproof.db`. |
| `GEMINI_API_KEY` | *(None / Optional)* | If set, uses Google Gemini for extraction with fallback to the local Hinglish parser. If omitted, displays `"key not set, using offline parser"`. |

---

## 🧪 Running Tests & Build Verification

The project includes unit tests covering:
- 28+ Hinglish / Hindi speech utterances.
- Hindi number words (`barah`, `bees`, `paanch`, `sau`, `hazaar`, `lakh`).
- Mathematical wage computations and boundary conditions.
- Balance queries (*"Mera kitna paisa baaki hai?"*, *"Ramesh se kitne lene hain?"*).
- Duplicate payment submission prevention.

```bash
# Run unit tests
npm test

# Run Next.js production build
npm run build
```

---

## 📱 Mobile-First User Experience

Designed specifically for single-handed usage on smartphones (optimized for 390px width):
- **Forest Green (`#2d6a4f`)**: Represents security, balance, and growth.
- **Warm Ivory (`#fdf8f0`)**: Soft on the eyes under outdoor sunlight.
- **Marigold Accent (`#f4a228`)**: Highlights pending actions and confirmations.
- **Large Touch Targets & High Contrast Typography**.
- **Bilingual Hindi & English UI Labels**.

---

## ⚠️ Important Legal & Identity Disclaimer

1. **Not Legally Binding**: BolProof records are self-reported mutual notes for personal reference. BolProof does not claim legal enforceability in a court of law.
2. **Voice Acknowledgement is Not Verified Identity**: Spoken agreement or web link responses reflect informal acknowledgment between two parties and do not constitute KYC, digital signature, or verified identity under the Information Technology Act.
3. **Consent First**: Users are shown a clear consent note before recording audio.
