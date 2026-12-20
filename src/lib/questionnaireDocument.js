/** Builds the SR&ED project documentation as an editable Word document, with the questions of documentSections only. CRA lines and word limits are only in the app. Load it with import(): the docx package is large. */
import {
  AlignmentType, Document, Footer, Header, HeadingLevel, Packer, PageNumber, Paragraph, TextRun,
} from 'docx';
import { documentSections } from '@/config';
import { formatDate } from '@/lib/dates';

/* Word measures pages in twentieths of a point and type in half points. */
const INCH = 1440;
const PAGE = { width: 8.5 * INCH, height: 11 * INCH };
const FONT = 'Calibri';
const GREEN = '06695C';
const GREY = '55647A';

const shown = ({ type }, answer) => (type === 'date' && answer ? formatDate(answer) : answer);

/** A blank line starts a new paragraph, and a single line break stays one, as if the answer had been typed in Word. */
function answerParagraphs(answer) {
  if (!answer) return [new Paragraph({ style: 'Answer', children: [new TextRun({ text: 'Not answered', italics: true, color: GREY })] })];
  return answer.split(/\n(?:[^\S\n]*\n)+/).map((paragraph) => new Paragraph({
    style: 'Answer', children: paragraph.split('\n').map((text, index) => new TextRun({ text, break: index ? 1 : undefined })),
  }));
}

/**
 * @param {Record<string, string>} answers by question key
 * @param {string[]} chosenKeys questions to add to those the document always has
 * @returns {Promise<Blob>}
 */
export async function createQuestionnaireDocument(answers, chosenKeys) {
  const small = (children, alignment) => new Paragraph({ alignment, children: children.map((child) => new TextRun({ size: 18, color: GREY, ...child })) });
  const name = answers['project.name'];
  const code = answers['project.identificationCode'];
  const sections = documentSections(chosenKeys).flatMap(({ title, questions }) => [
    new Paragraph({ heading: HeadingLevel.HEADING_1, text: title }),
    ...questions.flatMap((question, index) => [
      new Paragraph({ style: 'Question', text: `${index + 1}. ${question.text}` }),
      ...answerParagraphs(shown(question, answers[question.key])),
    ]),
  ]);

  const heading = (size, color, before, after) => ({
    run: { font: FONT, size, bold: true, color }, paragraph: { spacing: { before, after }, keepNext: true, keepLines: true },
  });
  const paragraphStyle = (id, run, paragraph) => ({ id, name: id, basedOn: 'Normal', next: 'Answer', quickFormat: true, run, paragraph });
  const file = new Document({
    title: `SR&ED Project Documentation: ${name}`,
    creator: 'VYOMARIS',
    styles: {
      default: {
        document: { run: { font: FONT, size: 22, language: { value: 'en-CA' } }, paragraph: { spacing: { line: 276 } } },
        title: { run: { font: FONT, size: 40, bold: true, color: GREEN }, paragraph: { spacing: { after: 60 } } },
        heading1: heading(28, GREEN, 420, 120),
      },
      paragraphStyles: [
        paragraphStyle('Question', { bold: true }, { spacing: { before: 200, after: 80 }, keepNext: true, keepLines: true }),
        paragraphStyle('Answer', {}, { spacing: { after: 120 }, widowControl: true }),
      ],
    },
    sections: [{
      properties: { page: { size: PAGE, margin: { top: INCH, right: INCH, bottom: INCH, left: INCH } } },
      headers: { default: new Header({ children: [small([{ text: code ? `${name}  |  ${code}` : name }])] }) },
      footers: {
        default: new Footer({
          children: [small([{ text: 'SR&ED Project Documentation  |  Page ' }, { children: [PageNumber.CURRENT] }, { text: ' of ' }, { children: [PageNumber.TOTAL_PAGES] }], AlignmentType.RIGHT)],
        }),
      },
      children: [
        new Paragraph({ heading: HeadingLevel.TITLE, text: 'SR&ED Project Documentation' }),
        ...sections,
      ],
    }],
  });
  return new Blob([await Packer.toArrayBuffer(file)], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
}
