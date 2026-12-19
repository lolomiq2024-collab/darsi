export type QuizQuestion = {
  id: string;
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string;
};

export type Lesson = {
  id: string;
  title: string;
  subject: string;
  grade: string;
  unit: string;
  edition: string;
  durationMinutes: number;
  progress: number;
  icon: string;
  tone: string;
  accent?: string;
  summary: string;
  keyIdeas: string[];
  questions: QuizQuestion[];
};

export const studySubjects = [
  { id: "math", name: "الرياضيات", icon: "calculator-outline", tone: "#E8F4EE", accent: "#33876B", progress: 64, lessons: 12 },
  { id: "science", name: "العلوم", icon: "flask-outline", tone: "#F1EDFA", accent: "#7860AA", progress: 38, lessons: 9 },
  { id: "arabic", name: "لغتي", icon: "book-outline", tone: "#FFF2E5", accent: "#C47A34", progress: 72, lessons: 10 },
];

export const lessons: Lesson[] = [
  {
    id: "percentages",
    title: "النسبة المئوية",
    subject: "الرياضيات",
    grade: "الصف الثالث المتوسط",
    unit: "النسب والتناسب",
    edition: "طبعة ١٤٤٦ هـ",
    durationMinutes: 12,
    progress: 42,
    icon: "calculator-outline",
    tone: "#E8F4EE",
    summary: "النسبة المئوية طريقة لكتابة جزء من مئة. عندما نقول ٢٥٪، فنحن نعني ٢٥ جزءًا من أصل ١٠٠؛ لذلك يمكن تحويلها إلى كسر بقسمة العدد على ١٠٠، أو إلى عدد عشري بقسمته على ١٠٠.",
    keyIdeas: [
      "الرمز ٪ يعني «من كل مئة».",
      "لتحويل النسبة إلى عدد عشري، اقسم على ١٠٠ أو حرّك الفاصلة منزلتين إلى اليسار.",
      "لإيجاد نسبة من كمية، حوّل النسبة إلى عدد عشري ثم اضربها في الكمية.",
    ],
    questions: [
      { id: "p1", prompt: "ما العدد العشري الذي يساوي ٢٥٪؟", options: ["٠٫٢٥", "٢٫٥", "٢٥٠"], correctIndex: 0, explanation: "٢٥٪ تعني ٢٥ من ١٠٠، أي ٢٥ ÷ ١٠٠ = ٠٫٢٥." },
      { id: "p2", prompt: "ما قيمة ١٠٪ من ٨٠؟", options: ["٨", "١٠", "١٨"], correctIndex: 0, explanation: "١٠٪ = ٠٫١، و٠٫١ × ٨٠ = ٨." },
      { id: "p3", prompt: "أي كسر يمثل ٥٠٪ في أبسط صورة؟", options: ["١⁄٥", "١⁄٢", "٢⁄٥"], correctIndex: 1, explanation: "٥٠ من ١٠٠ تختصر بقسمة البسط والمقام على ٥٠ إلى ١⁄٢." },
    ],
  },
  {
    id: "cells",
    title: "تركيب الخلية",
    subject: "العلوم",
    grade: "الصف الثالث المتوسط",
    unit: "أجهزة جسم الإنسان",
    edition: "طبعة ١٤٤٦ هـ",
    durationMinutes: 15,
    progress: 0,
    icon: "flask-outline",
    tone: "#F1EDFA",
    summary: "الخلية هي الوحدة الأساسية لبناء أجسام الكائنات الحية. تحيط بها أغشية تنظّم مرور المواد، وتحتوي مكوّنات متخصصة تؤدي أدوارًا مختلفة تحفظ الحياة.",
    keyIdeas: [
      "الغشاء البلازمي ينظم دخول المواد وخروجها.",
      "النواة تحفظ المادة الوراثية وتنسق كثيرًا من أنشطة الخلية.",
      "السيتوبلازم مادة هلامية تجري فيها تفاعلات الخلية.",
    ],
    questions: [
      { id: "c1", prompt: "أي جزء ينظم مرور المواد إلى الخلية ومنها؟", options: ["الغشاء البلازمي", "النواة", "السيتوبلازم"], correctIndex: 0, explanation: "الغشاء البلازمي يعمل حاجزًا منظمًا لحركة المواد." },
      { id: "c2", prompt: "أين توجد المادة الوراثية في الخلية غالبًا؟", options: ["الغشاء", "النواة", "الجدار الخارجي فقط"], correctIndex: 1, explanation: "توجد المادة الوراثية في النواة في الخلايا حقيقية النواة." },
      { id: "c3", prompt: "ما الوصف الأقرب للسيتوبلازم؟", options: ["مادة هلامية داخل الخلية", "غطاء صلب خارج الجسم", "وعاء دموي"], correctIndex: 0, explanation: "السيتوبلازم مادة هلامية تملأ جزءًا كبيرًا من داخل الخلية." },
    ],
  },
  {
    id: "reading",
    title: "الفكرة الرئيسة والدليل",
    subject: "لغتي",
    grade: "الصف الثالث المتوسط",
    unit: "مهارات القراءة",
    edition: "طبعة ١٤٤٦ هـ",
    durationMinutes: 10,
    progress: 70,
    icon: "book-outline",
    tone: "#FFF2E5",
    accent: "#C47A34",
    summary: "الفكرة الرئيسة هي المعنى الأهم الذي يريد النص إيصاله، أما الدليل فهو معلومة أو مثال من النص يوضح هذه الفكرة ويدعمها.",
    keyIdeas: [
      "اسأل: ما الفكرة التي تتكرر أو تجمع تفاصيل الفقرة؟",
      "ميّز بين الفكرة العامة والتفصيل الجزئي.",
      "استشهد بعبارة أو مثال من النص لدعم فهمك.",
    ],
    questions: [
      { id: "r1", prompt: "ما أفضل وصف للدليل في النص؟", options: ["تفصيل يدعم فكرة", "عنوان الكتاب", "رأي لا علاقة له بالنص"], correctIndex: 0, explanation: "الدليل عبارة أو حقيقة من النص تساند الفكرة الرئيسة." },
      { id: "r2", prompt: "كيف نبحث عن الفكرة الرئيسة؟", options: ["نجمع المعنى الذي تربط به التفاصيل", "نختار أطول كلمة", "نقرأ العنوان فقط"], correctIndex: 0, explanation: "غالبًا تجمع الفكرة الرئيسة تفاصيل الفقرة في معنى واحد." },
      { id: "r3", prompt: "أي خيار يعد دليلًا؟", options: ["رقم أو مثال ذكره النص", "توقع شخصي غير مذكور", "اسم القارئ"], correctIndex: 0, explanation: "يكون الدليل مستندًا إلى معلومات أو أمثلة في النص نفسه." },
    ],
  },
];

export const getLesson = (id?: string) => lessons.find((lesson) => lesson.id === id) ?? lessons[0];
