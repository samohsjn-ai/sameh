import 'dotenv/config';
import express from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '15mb' }));

const PORT = Number(process.env.PORT) || 3000;

function getAiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in server secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function stripDataUrlPrefix(input: string): string {
  const idx = input.indexOf(',');
  return idx !== -1 ? input.slice(idx + 1) : input;
}

function handleAiError(res: express.Response, err: unknown) {
  const message = err instanceof Error ? err.message : String(err);
  console.error('[AI API Error]', message);
  const status = message.includes('GEMINI_API_KEY') ? 503 : 500;
  res.status(status).json({ error: message });
}

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'GOODIES IPM Server' });
});

// 1. Analyze Factory Layout Map using AI Vision
app.post('/api/ai/analyze-layout', async (req, res) => {
  try {
    const { imageBase64, mimeType, fileName } = req.body as {
      imageBase64?: string;
      mimeType?: string;
      fileName?: string;
    };
    if (!imageBase64 || !mimeType) {
      return res.status(400).json({ error: 'imageBase64 and mimeType are required' });
    }

    const ai = getAiClient();
    const blockType = mimeType === 'application/pdf' ? 'document' : 'image';
    const base64Data = stripDataUrlPrefix(imageBase64);

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction:
        'أنت خبير هندسة صناعية وسلامة غذاء متخصص في تحليل خرائط المصانع (Factory Floor Plans) لبرامج مكافحة الآفات المتكاملة (IPM). حلل الصورة بدقة واستخرج المناطق والغرف والممرات الظاهرة بإحداثيات نسبية من 0 إلى 100. جميع النتائج استرشادية وتحتاج إلى مراجعة واعتماد المستخدم.',
      input: [
        {
          type: blockType,
          mime_type: mimeType,
          data: base64Data,
        } as any,
        {
          type: 'text',
          text: `حلل مخطط المصنع المرفق (${fileName || 'factory-layout'}) واقترح المناطق الرئيسية (مثل صالة الإنتاج، مخزن الخامات، التعبئة والتغليف، غرف التبريد، أرصفة الشحن، الممرات، المختبر) مع إحداثياتها النسبية (x, y, width, height) من 0 إلى 100، ومستوى خطر الآفات، والعدد الاسترشادي لمحطات المكافحة. اكتب ملخصاً فنياً باللغة العربية.`,
        },
      ],
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            summary: { type: 'string' },
            zones: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  name: { type: 'string' },
                  nameEn: { type: 'string' },
                  x: { type: 'number' },
                  y: { type: 'number' },
                  width: { type: 'number' },
                  height: { type: 'number' },
                  riskLevel: { type: 'string', enum: ['critical', 'high', 'medium', 'low'] },
                  suggestedStationType: { type: 'string' },
                  suggestedStationCount: { type: 'number' },
                },
                required: ['name', 'x', 'y', 'width', 'height', 'riskLevel'],
              },
            },
          },
          required: ['summary', 'zones'],
        },
      },
      store: false,
    });

    const parsed = JSON.parse(interaction.output_text?.trim() || '{"summary":"","zones":[]}');
    res.json({
      ...parsed,
      advisoryNotice: 'تنبيه: هذه البيانات مستخرجة آلياً بالذكاء الاصطناعي ويجب مراجعتها واعتمادها يدوياً قبل اعتبارها مؤكدة.',
    });
  } catch (err) {
    handleAiError(res, err);
  }
});

// 2. Analyze Pest Incident Photo (Advisory Vision Analysis)
app.post('/api/ai/analyze-incident', async (req, res) => {
  try {
    const { imageBase64, mimeType, description, zoneName } = req.body as {
      imageBase64?: string;
      mimeType?: string;
      description?: string;
      zoneName?: string;
    };
    if (!imageBase64 || !mimeType) {
      return res.status(400).json({ error: 'imageBase64 and mimeType are required' });
    }

    const ai = getAiClient();
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction:
        'أنت استشاري سلامة غذاء ومكافحة آفات (IPM) متخصص في مصانع الأغذية. مهمتك تقديم تقييم استرشادي مبدئي لصور الإصابات بالآفات فقط، مع التوضيح دائماً أن القرار النهائي والتشخيص المعتمد يرجع لمهندس الجودة المختص.',
      input: [
        {
          type: 'image',
          mime_type: mimeType,
          data: stripDataUrlPrefix(imageBase64),
        },
        {
          type: 'text',
          text: `افحص صورة الإصابة المرفقة. المنطقة: ${zoneName || 'غير محددة'}. وصف المهندس: ${description || 'لا يوجد وصف'}. اقترح نوع الآفة المبدئي، والخصائص الظاهرة، ومستوى أولوية المتابعة، وإجراءات التحقق الفورية، والإجراء التصحيحي المقترح.`,
        },
      ],
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            suspectedPestType: {
              type: 'string',
              enum: ['rodents', 'flying_insects', 'crawling_insects', 'stored_product_insects', 'birds', 'other'],
            },
            pestNameAr: { type: 'string' },
            visualCharacteristics: { type: 'string' },
            suggestedSeverity: { type: 'string', enum: ['critical', 'high', 'medium', 'low'] },
            immediateChecks: { type: 'array', items: { type: 'string' } },
            suggestedCorrectiveAction: { type: 'string' },
            confidenceNote: { type: 'string' },
          },
          required: ['suspectedPestType', 'pestNameAr', 'visualCharacteristics', 'suggestedSeverity', 'immediateChecks', 'suggestedCorrectiveAction'],
        },
      },
      store: false,
    });

    const parsed = JSON.parse(interaction.output_text?.trim() || '{}');
    res.json({
      ...parsed,
      disclaimer: 'هذا التحليل استرشادي فقط بالذكاء الاصطناعي ولا يمثل تشخيصاً مؤكداً أو بديلاً عن التقييم الفني لمهندس الجودة.',
    });
  } catch (err) {
    handleAiError(res, err);
  }
});

// 3. OCR Extract Data from Certificates, Legal Docs, and Contracts
app.post('/api/ai/ocr-document', async (req, res) => {
  try {
    const { fileBase64, mimeType, documentKind } = req.body as {
      fileBase64?: string;
      mimeType?: string;
      documentKind?: string;
    };
    if (!fileBase64 || !mimeType) {
      return res.status(400).json({ error: 'fileBase64 and mimeType are required' });
    }

    const ai = getAiClient();
    const blockType = mimeType === 'application/pdf' ? 'document' : 'image';

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction:
        'أنت محرك OCR متخصص في قراءة المستندات الرسمية والعقود والتراخيص وشهادات التدريب باللغتين العربية والإنجليزية. استخرج البيانات بدقة في صيغة JSON مع تحويل التواريخ إلى صيغة YYYY-MM-DD إن أمكن. إذا لم تجد حقلاً اتركه نصاً فارغاً.',
      input: [
        {
          type: blockType,
          mime_type: mimeType,
          data: stripDataUrlPrefix(fileBase64),
        } as any,
        {
          type: 'text',
          text: `اقرأ المستند المرفق (النوع المتوقع: ${documentKind || 'certificate'}) واستخرج العنوان، اسم الشخص/الشركة، الجهة المصدرة، رقم المستند/الترخيص، تاريخ الإصدار، تاريخ الانتهاء، التخصص، وملخصاً مختصراً بالعربية.`,
        },
      ],
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            holderName: { type: 'string' },
            issuer: { type: 'string' },
            documentNumber: { type: 'string' },
            issueDate: { type: 'string' },
            expiryDate: { type: 'string' },
            specialty: { type: 'string' },
            summary: { type: 'string' },
            notes: { type: 'string' },
          },
          required: ['title', 'issuer', 'summary'],
        },
      },
      store: false,
    });

    const parsed = JSON.parse(interaction.output_text?.trim() || '{}');
    res.json({
      ...parsed,
      advisoryNotice: 'تم استخراج البيانات آلياً عبر OCR — يرجى المراجعة والاعتماد بواسطة مدير الجودة.',
    });
  } catch (err) {
    handleAiError(res, err);
  }
});

// 3b. AI Vision & OCR Insect Trap Scanner (Species Identification & Automated Count)
app.post('/api/ai/scan-trap', async (req, res) => {
  try {
    const { imageBase64, mimeType, stationCode, zoneName, trapType } = req.body as {
      imageBase64?: string;
      mimeType?: string;
      stationCode?: string;
      zoneName?: string;
      trapType?: string;
    };
    if (!imageBase64 || !mimeType) {
      return res.status(400).json({ error: 'imageBase64 and mimeType are required' });
    }

    const ai = getAiClient();
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction:
        'أنت خبير حشرات صناعية وسلامة غذاء (Entomology & Food Safety / BRCGS / IPM) متخصص في تحليل صور مصائد الحشرات اللاصقة ومصائد الضوء (ILT Glue Boards / Sticky Traps / Pheromone Traps). مهمتك: (1) قراءة أي نصوص أو أكواد محطات أو تواريخ مكتوبة على المصيدة باستخدام OCR، (2) تصنيف وعدّ جميع الحشرات أو الآفات الظاهرة بدقة قدر الإمكان حسب النوع (الاسم بالعربية والإنجليزية والفئة والعدد ومستوى الثقة)، (3) تقديم تقييم مخاطر وتوصية فنية عملية بالعربية. جميع الأرقام والأنواع استرشادية وتخضع لمراجعة واعتماد مهندس الجودة قبل الإغلاق الرسمي.',
      input: [
        {
          type: 'image',
          mime_type: mimeType,
          data: stripDataUrlPrefix(imageBase64),
        },
        {
          type: 'text',
          text: `افحص صورة مصيدة الحشرات المرفقة بدقة. كود المحطة المدخل إن وجد: ${stationCode || 'غير محدد'}. المنطقة: ${zoneName || 'غير محددة'}. نوع المصيدة المتوقع: ${trapType || 'glue_board'}. استخرج النصوص المكتوبة على البطاقة (OCR)، عدّ وصنّف كل نوع حشرة ظاهر، احسب الإجمالي، وقدّم تقييم الخطورة والتوصية التصحيحية بالعربية.`,
        },
      ],
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            detectedStationCode: { type: 'string' },
            detectedDateText: { type: 'string' },
            ocrTextRaw: { type: 'string' },
            trapTypeDetected: {
              type: 'string',
              enum: ['glue_board', 'ilt_uv', 'pheromone', 'crawling_sticky', 'rodent_glue', 'unknown'],
            },
            totalCount: { type: 'number' },
            speciesBreakdown: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  speciesAr: { type: 'string' },
                  speciesEn: { type: 'string' },
                  category: {
                    type: 'string',
                    enum: ['rodents', 'flying_insects', 'crawling_insects', 'stored_product_insects', 'birds', 'other'],
                  },
                  count: { type: 'number' },
                  confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
                  notes: { type: 'string' },
                },
                required: ['speciesAr', 'speciesEn', 'category', 'count', 'confidence'],
              },
            },
            riskLevel: { type: 'string', enum: ['critical', 'high', 'medium', 'low'] },
            recommendedStationStatus: { type: 'string', enum: ['active', 'needs_followup', 'infestation'] },
            summaryAr: { type: 'string' },
            recommendedActionAr: { type: 'string' },
          },
          required: [
            'trapTypeDetected',
            'totalCount',
            'speciesBreakdown',
            'riskLevel',
            'recommendedStationStatus',
            'summaryAr',
            'recommendedActionAr',
          ],
        },
      },
      store: false,
    });

    const parsed = JSON.parse(interaction.output_text?.trim() || '{}');
    res.json({
      ...parsed,
      advisoryNotice:
        'تنبيه: نتائج العدّ وتصنيف الأنواع وقراءة OCR مستخرجة آلياً بالذكاء الاصطناعي وتحتاج لمراجعة واعتماد مهندس الجودة قبل اعتمادها رسمياً.',
    });
  } catch (err) {
    handleAiError(res, err);
  }
});

// 4. Generate Arabic IPM AI Summaries / Visit Drafts / CAPA Suggestions / Trend Analysis
app.post('/api/ai/generate-summary', async (req, res) => {
  try {
    const { contextType, payload } = req.body as {
      contextType?: string;
      payload?: unknown;
    };
    if (!contextType || !payload) {
      return res.status(400).json({ error: 'contextType and payload are required' });
    }

    const prompts: Record<string, string> = {
      monthly_performance:
        'أعد ملخصاً تنفيذياً احترافياً باللغة العربية لأداء شركة بافلي (Pavly) لمكافحة الآفات بناءً على البيانات الفعلية المرفقة، موضحاً نقاط القوة، أوجه القصور، مخاطر تكرار الإصابات، وأولويات التحسين المقترحة للمراجعة البشرية.',
      visit_draft:
        'أعد مسودة تقرير زيارة فنية احترافية باللغة العربية لمدير الجودة بشركة GOODIES EGYPT CHTURA بناءً على بيانات الزيارة والمحطات المفحوصة وغير المفحوصة والملاحظات.',
      trend_analysis:
        'حلل اتجاهات الإصابات وتكرارها في مناطق المصنع بناءً على البيانات المرفقة، واقترح المناطق ذات الأولوية العالية للفحص وإجراءات وقائية عملية للمراجعة البشرية.',
      capa_suggestion:
        'اقترح تحليل سبب جذري (Root Cause) مبدئي وخطة إجراء تصحيحي ووقائي (CAPA) مقترحة لمعالجة حالة عدم المطابقة المرفقة، مع تحديد كيفية التحقق من الفاعلية.',
    };

    const ai = getAiClient();
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction:
        'أنت مستشار خبير في نظم سلامة الغذاء وإدارة مكافحة الآفات المتكاملة (IPM / BRCGS / ISO 22000) لشركة GOODIES EGYPT CHTURA. اكتب بالعربية الفصحى المهنية الواضحة باستخدام مصطلحات فنية إنجليزية عند اللزوم. لا تعتمد أو تغلق أي سجل تلقائياً؛ قدم توصيات استرشادية للمراجعة البشرية فقط.',
      input: `${prompts[contextType] || 'حلل البيانات التالية وقدم ملخصاً فنياً:'}\n\nالبيانات الفعلية:\n${JSON.stringify(payload, null, 2)}`,
      store: false,
    });

    res.json({
      text: interaction.output_text || '',
      advisoryNotice: 'مسودة استرشادية مولدة بالذكاء الاصطناعي وتخضع لمراجعة واعتماد المستخدم المخول.',
    });
  } catch (err) {
    handleAiError(res, err);
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`GOODIES IPM Server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
