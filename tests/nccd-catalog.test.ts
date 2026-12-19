import { describe, expect, it } from "vitest";
import { parseNccdCatalog } from "../lib/nccd-catalog";

const pageUrl = "https://nccd.gov.jo/ar/pages/TextBooksGrade/68";

describe("parseNccdCatalog", () => {
  it("extracts student books and workbooks with the matching term and source URL", () => {
    const html = `
      <main>
        <div class="book-card">
          <span>الرياضيات</span><p>الصف الأول - الفصل الدراسي الأول</p><b>كتاب الطالب</b>
          <a href="/media/math-student.pdf">تحميل PDF</a>
        </div>
        <table><tr><td>اللغة العربية</td><td>الصف الأول - الفصل الدراسي الثاني</td><td>كتاب التمارين</td>
          <td><a href="https://nccd.gov.jo/media/arabic-exercises.PDF">PDF</a></td></tr></table>
      </main>`;

    const records = parseNccdCatalog(html, "68", pageUrl);
    expect(records).toHaveLength(2);
    expect(records[0]).toMatchObject({
      subject: "الرياضيات",
      term: 1,
      type: "كتاب الطالب",
      pdfUrl: "https://nccd.gov.jo/media/math-student.pdf",
      source: "المركز الوطني لتطوير المناهج - الأردن",
      sourceUrl: "https://nccd.gov.jo/media/math-student.pdf",
      gradeId: "68",
    });
    expect(records[1]).toMatchObject({ subject: "اللغة العربية", term: 2, type: "كتاب التمارين" });
  });

  it("excludes teacher guides, answer keys, non-PDFs, and off-domain URLs", () => {
    const html = `
      <div>العلوم الصف الأول الفصل الدراسي الأول دليل المعلم <a href="https://nccd.gov.jo/guides/teacher.pdf">PDF</a></div>
      <div>العلوم الصف الأول الفصل الدراسي الأول إجابات كتاب الطالب <a href="https://nccd.gov.jo/answers/answers.pdf">PDF</a></div>
      <div>الرياضيات الصف الأول الفصل الدراسي الأول حلول الاسئلة - كتاب الطالب <a href="https://nccd.gov.jo/answers/solutions.pdf">PDF</a></div>
      <div>العلوم الصف الأول الفصل الدراسي الأول كتاب الطالب <a href="http://nccd.gov.jo/book.pdf">HTTP</a></div>
      <div>العلوم الصف الأول الفصل الدراسي الأول كتاب الطالب <a href="https://evil.example/book.pdf">External</a></div>
      <div>العلوم الصف الأول الفصل الدراسي الأول كتاب الطالب <a href="https://nccd.gov.jo/book.doc">Not a PDF</a></div>
    `;
    expect(parseNccdCatalog(html, "68", pageUrl)).toEqual([]);
  });

  it("deduplicates repeated links and refuses non-NCCD hosts", () => {
    const html = `
      <div>العلوم الصف الأول الفصل الدراسي الأول كتاب الطالب <a href="/books/science.pdf">تنزيل</a></div>
      <div>العلوم الصف الأول الفصل الدراسي الأول كتاب الطالب <a href="/books/science.pdf">تنزيل مكرر</a></div>
    `;
    expect(parseNccdCatalog(html, "68", pageUrl)).toHaveLength(1);
    expect(parseNccdCatalog(html, "68", "https://evil.example/page")).toEqual([]);
  });
  it("rejects grade IDs outside the fixed official grade map", () => {
    const html = `<div>العلوم الصف الأول الفصل الدراسي الأول كتاب الطالب <a href="/books/science.pdf">تنزيل</a></div>`;
    expect(parseNccdCatalog(html, "999")).toEqual([]);
  });

});
