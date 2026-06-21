import { spawn } from "node:child_process";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const maxDuration = 60;

type GeminiTurn = { role: "user" | "model"; text: string };

const SYSTEM_PYTHON =
  process.env.VENV_PYTHON ?? (process.platform === "win32" ? "python" : "python3");
const VENV_DIR = path.resolve(process.cwd(), ".pybuild");
const VENV_PYTHON =
  process.platform === "win32"
    ? path.join(VENV_DIR, "Scripts", "python.exe")
    : path.join(VENV_DIR, "bin", "python");
const CLIENT_JAR = path.resolve(process.cwd(), "public/client.jar");
const NORMALIZE_SCHEM_SCRIPT = path.resolve(process.cwd(), "scripts/normalize_schem.py");

const FLASH_MODEL = process.env.GEMINI_FLASH_MODEL ?? "gemini-2.5-flash-lite";
const PRO_MODEL = process.env.GEMINI_PRO_MODEL ?? process.env.GEMINI_MODEL ?? "gemini-2.5-flash";

const SYSTEM_INSTRUCTION = `Output a runnable Python script using the mcschematic library that builds the requested Minecraft structure with its minimum corner at (0,0,0). Python only, no markdown fences.

EXACT mcschematic API - use these calls and ONLY these calls:
  import sys, mcschematic
  schem = mcschematic.MCSchematic()
  schem.setBlock((x, y, z), "minecraft:stone")
  schem.save(sys.argv[1], sys.argv[2], mcschematic.Version.JE_1_20_1)

Hard limits:
  - Keep the build inside x=0..95, y=0..95, z=0..95.
  - Prefer loops and helper functions instead of listing thousands of setBlock calls.
  - Use common valid Minecraft Java block ids.
  - For blocks with state (stairs, slabs, doors, trapdoors, fences, walls, buttons, etc.), use full bracket notation, e.g. minecraft:oak_stairs[facing=north,half=bottom,shape=straight,waterlogged=false].
  - Do not import anything except sys and mcschematic.
  - Do not read files, write files, open network connections, spawn processes, or inspect the environment.

Do NOT invent methods. There is no create_structure, no set_block, no Schematic(), no Version.JE_1_20_1.create_structure(). The constructor is mcschematic.MCSchematic() with no args. The block setter is .setBlock((x,y,z), id) - camelCase, tuple coord.`;

const PASS_PROMPTS: { label: string; instruction: string; model: string; thinkingBudget: number }[] = [
  {
    label: "massing",
    model: FLASH_MODEL,
    thinkingBudget: 0,
    instruction: [
      "PASS 1 - ROUGH MASSING.",
      "Output the simplest correct blocky placeholder for the requested structure.",
      "Use one primary block and optionally one secondary block for roof or trim.",
      "Include footprint, walls, floors, and a simple roof if relevant.",
      "Keep it compact and obviously runnable.",
    ].join(" "),
  },
  {
    label: "design",
    model: PRO_MODEL,
    thinkingBudget: 1024,
    instruction: [
      "PASS 2 - DETAIL THE EXISTING MASS.",
      "Preserve the load-bearing geometry from the previous script.",
      "Output the COMPLETE updated Python script, not a diff.",
      "Add detail by extension: trim, windows, doors, overhangs, roof layers, lanterns, paths, small landscaping, and interior light where appropriate.",
      "Do not redesign the whole footprint. Do not remove most pass-1 blocks.",
      "Python only, no markdown fences, do not truncate.",
    ].join(" "),
  },
];

let mcschematicReady = false;

export async function POST(request: Request) {
  try {
    const { prompt } = await request.json();

    if (typeof prompt !== "string" || prompt.trim().length === 0) {
      return NextResponse.json({ error: "Prompt is required" }, { status: 400 });
    }

    await ensureMcschematic(console.log);

    const { base64Schematic, script, pass } = await buildSchematicFromPrompt(
      prompt,
      console.log,
    );

    return NextResponse.json({
      base64Schematic,
      plan: {
        name: prompt.slice(0, 64),
        generator: "gemini-mcschematic",
        pass,
      },
      script,
    });
  } catch (error) {
    console.error("API Error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to generate structure" },
      { status: 500 },
    );
  }
}

async function buildSchematicFromPrompt(
  userPrompt: string,
  log: (message: string) => void,
) {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "cubitect-build-"));
  const schemName = "out";
  const turns: GeminiTurn[] = [];
  let script = "";
  let finalSchemPath = "";
  let finalPass = PASS_PROMPTS[PASS_PROMPTS.length - 1].label;

  try {
    for (let pass = 0; pass < PASS_PROMPTS.length; pass += 1) {
      const { label, instruction, model, thinkingBudget } = PASS_PROMPTS[pass];
      const isFinal = pass === PASS_PROMPTS.length - 1;

      log(`[cubitect] pass ${pass + 1}/${PASS_PROMPTS.length} (${label}) via ${model}`);

      if (pass === 0) {
        turns.push({ role: "user", text: `${instruction}\n\nUser request: ${userPrompt}` });
      } else {
        turns.push({ role: "model", text: script });
        turns.push({
          role: "user",
          text: `${instruction}\n\nOriginal user request: ${userPrompt}`,
        });
      }

      script = await callGemini(turns, { model, thinkingBudget });
      assertSafeGeneratedPython(script);

      const passDir = path.join(tmpDir, `pass${pass}`);
      await fs.mkdir(passDir, { recursive: true });
      const scriptPath = path.join(passDir, "build.py");
      const schemPath = path.join(passDir, `${schemName}.schem`);

      await writeScriptWithFixes({
        scriptPath,
        turns,
        model,
        thinkingBudget,
        log,
        getScript: () => script,
        setScript: (nextScript) => {
          script = nextScript;
          assertSafeGeneratedPython(script);
        },
      });

      const run = await runChild(VENV_PYTHON, [scriptPath, passDir, schemName], log);
      if (run.code !== 0) {
        if (isFinal) {
          throw new Error(`Build script failed: ${run.stderr.slice(0, 800)}`);
        }

        log(`[cubitect] ${label} pass failed, continuing to next pass`);
        continue;
      }

      await fs.access(schemPath);
      await normalizeSchemForViewer(schemPath, log);
      finalSchemPath = schemPath;
      finalPass = label;
    }

    if (!finalSchemPath) {
      throw new Error("Gemini did not produce a usable schematic");
    }

    const base64Schematic = await fs.readFile(finalSchemPath, "base64");
    return { base64Schematic, script, pass: finalPass };
  } finally {
    fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}

async function writeScriptWithFixes({
  scriptPath,
  turns,
  model,
  thinkingBudget,
  log,
  getScript,
  setScript,
}: {
  scriptPath: string;
  turns: GeminiTurn[];
  model: string;
  thinkingBudget: number;
  log: (message: string) => void;
  getScript: () => string;
  setScript: (script: string) => void;
}) {
  const maxFixAttempts = 2;

  for (let attempt = 0; attempt <= maxFixAttempts; attempt += 1) {
    await fs.writeFile(scriptPath, getScript(), "utf8");

    const check = await runChild(VENV_PYTHON, ["-m", "py_compile", scriptPath], log);
    if (check.code === 0) {
      return;
    }

    if (attempt === maxFixAttempts) {
      throw new Error(`Generated Python has syntax errors: ${check.stderr.slice(0, 800)}`);
    }

    log(`[cubitect] generated Python syntax error, asking Gemini to fix it`);
    turns.push({ role: "model", text: getScript() });
    turns.push({
      role: "user",
      text: [
        "Your script has a Python syntax error.",
        "Fix it and output the COMPLETE corrected script.",
        "Python only, no markdown fences, do not truncate.",
        "",
        "Error:",
        check.stderr.slice(0, 1200),
      ].join("\n"),
    });

    setScript(await callGemini(turns, { model, thinkingBudget }));
  }
}

async function callGemini(
  turns: GeminiTurn[],
  opts: { model: string; thinkingBudget: number },
) {
  const apiKey = process.env.GEMINI_API_KEY ?? process.env.GOOGLE_API_KEY;

  if (!apiKey) {
    throw new Error("Missing GEMINI_API_KEY in .env.local");
  }

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${opts.model}:generateContent?key=${apiKey}`;
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM_INSTRUCTION }] },
      contents: turns.map((turn) => ({
        role: turn.role,
        parts: [{ text: turn.text }],
      })),
      generationConfig: {
        temperature: 0.7,
        maxOutputTokens: 24576,
        thinkingConfig: { thinkingBudget: opts.thinkingBudget },
      },
    }),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Gemini ${response.status}: ${text.slice(0, 800)}`);
  }

  const data = (await response.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
  };
  const text =
    data.candidates?.[0]?.content?.parts?.map((part) => part.text ?? "").join("") ?? "";

  if (!text.trim()) {
    throw new Error("Gemini returned an empty response");
  }

  return stripFences(text);
}

function stripFences(value: string) {
  let text = value.trim();

  if (text.startsWith("```")) {
    text = text.replace(/^```(?:python)?\s*\n?/i, "");
    text = text.replace(/```\s*$/i, "");
  }

  return text.trim();
}

function assertSafeGeneratedPython(script: string) {
  const bannedPatterns = [
    /\bopen\s*\(/,
    /\beval\s*\(/,
    /\bexec\s*\(/,
    /\bcompile\s*\(/,
    /\b__import__\s*\(/,
    /\bsubprocess\b/,
    /\bos\b/,
    /\bpathlib\b/,
    /\bshutil\b/,
    /\bsocket\b/,
    /\brequests\b/,
    /\burllib\b/,
    /\bglob\b/,
    /\benviron\b/,
    /\bsystem\s*\(/,
    /\bpopen\s*\(/,
  ];

  for (const pattern of bannedPatterns) {
    if (pattern.test(script)) {
      throw new Error(`Generated Python failed safety check: ${pattern.source}`);
    }
  }

  const importLines = script
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.startsWith("import ") || line.startsWith("from "));

  for (const line of importLines) {
    if (line !== "import sys, mcschematic" && line !== "import mcschematic, sys") {
      throw new Error(`Generated Python used a disallowed import: ${line}`);
    }
  }
}

function runChild(
  cmd: string,
  args: string[],
  log: (message: string) => void,
): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { shell: false });
    let stdout = "";
    let stderr = "";

    child.stdout.on("data", (data) => {
      stdout += data.toString();
    });
    child.stderr.on("data", (data) => {
      stderr += data.toString();
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (stderr.trim()) {
        log(`[cubitect] ${cmd} stderr: ${stderr.trim().split("\n").slice(-3).join(" | ")}`);
      }

      resolve({ code: code ?? 0, stdout, stderr });
    });
  });
}

async function ensureMcschematic(log: (message: string) => void) {
  if (mcschematicReady) {
    return;
  }

  if (!(await venvExists())) {
    log(`[cubitect] creating Python venv at ${VENV_DIR}`);
    const create = await runChild(SYSTEM_PYTHON, ["-m", "venv", VENV_DIR], log);

    if (create.code !== 0) {
      throw new Error(`Failed to create Python venv: ${create.stderr.slice(0, 800)}`);
    }
  }

  const probe = await runChild(VENV_PYTHON, ["-c", "import mcschematic, nbtlib"], log);
  if (probe.code === 0) {
    mcschematicReady = true;
    return;
  }

  log("[cubitect] installing Python build deps into project venv");
  const install = await runChild(
    VENV_PYTHON,
    [
      "-m",
      "pip",
      "install",
      "--quiet",
      "--disable-pip-version-check",
      "mcschematic",
      "nbtlib",
    ],
    log,
  );

  if (install.code !== 0) {
    throw new Error(`pip install build deps failed: ${install.stderr.slice(0, 800)}`);
  }

  mcschematicReady = true;
}

async function normalizeSchemForViewer(
  schemPath: string,
  log: (message: string) => void,
) {
  const run = await runChild(
    VENV_PYTHON,
    [NORMALIZE_SCHEM_SCRIPT, schemPath, CLIENT_JAR],
    log,
  );

  if (run.code !== 0) {
    throw new Error(`Schematic normalization failed: ${run.stderr.slice(0, 800)}`);
  }
}

async function venvExists() {
  try {
    await fs.access(VENV_PYTHON);
    return true;
  } catch {
    return false;
  }
}
