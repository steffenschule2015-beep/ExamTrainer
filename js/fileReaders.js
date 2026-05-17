import * as pdfjsLib from "../vendor/pdfjs/pdf.min.mjs";

pdfjsLib.GlobalWorkerOptions.workerSrc = "./vendor/pdfjs/pdf.worker.min.mjs";

const decoder = new TextDecoder("utf-8");

export async function readReportFile(file) {
  if (!file) {
    throw new Error("Bitte wähle zuerst eine Reportdatei aus.");
  }

  const extension = file.name.split(".").pop()?.toLowerCase();
  const buffer = await file.arrayBuffer();

  if (extension === "txt" || file.type === "text/plain") {
    return decoder.decode(buffer);
  }

  if (extension === "pdf" || file.type === "application/pdf") {
    return readPdf(buffer);
  }

  if (
    extension === "docx" ||
    file.type === "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  ) {
    return readDocx(buffer);
  }

  throw new Error("Dieses Dateiformat wird nicht unterstützt. Bitte lade eine PDF-, DOCX- oder TXT-Datei hoch.");
}

async function readPdf(buffer) {
  try {
    const task = pdfjsLib.getDocument({ data: buffer, useWorkerFetch: false, isEvalSupported: false });
    const pdf = await task.promise;
    const pages = [];

    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber);
      const textContent = await page.getTextContent();
      const pageText = textContent.items.map((item) => item.str).join(" ");
      pages.push(pageText);
    }

    const text = cleanText(pages.join("\n"));
    if (text.length < 60) {
      throw new Error("Der PDF-Text konnte nicht zuverlässig gelesen werden. Bitte exportiere den Report als TXT oder DOCX.");
    }
    return text;
  } catch (error) {
    throw new Error(error.message || "Der PDF-Text konnte nicht gelesen werden.");
  }
}

async function readDocx(buffer) {
  try {
    const files = await unzipDocx(buffer);
    const documentXml = files.get("word/document.xml");
    if (!documentXml) {
      throw new Error("In der DOCX-Datei wurde kein lesbarer Dokumenttext gefunden.");
    }

    const text = xmlToPlainText(documentXml);
    if (text.length < 60) {
      throw new Error("Der DOCX-Text ist zu kurz oder konnte nicht zuverlässig gelesen werden.");
    }
    return text;
  } catch (error) {
    throw new Error(error.message || "Die DOCX-Datei konnte nicht gelesen werden.");
  }
}

async function unzipDocx(buffer) {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  const endOffset = findEndOfCentralDirectory(view);
  const entryCount = view.getUint16(endOffset + 10, true);
  const centralDirectoryOffset = view.getUint32(endOffset + 16, true);
  const files = new Map();
  let offset = centralDirectoryOffset;

  for (let index = 0; index < entryCount; index += 1) {
    if (view.getUint32(offset, true) !== 0x02014b50) {
      throw new Error("Die DOCX-Struktur konnte nicht gelesen werden.");
    }

    const compressionMethod = view.getUint16(offset + 10, true);
    const compressedSize = view.getUint32(offset + 20, true);
    const fileNameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    const localHeaderOffset = view.getUint32(offset + 42, true);
    const fileName = decoder.decode(bytes.slice(offset + 46, offset + 46 + fileNameLength));

    if (fileName === "word/document.xml") {
      const localFileNameLength = view.getUint16(localHeaderOffset + 26, true);
      const localExtraLength = view.getUint16(localHeaderOffset + 28, true);
      const dataStart = localHeaderOffset + 30 + localFileNameLength + localExtraLength;
      const compressed = bytes.slice(dataStart, dataStart + compressedSize);
      const data =
        compressionMethod === 0
          ? compressed
          : compressionMethod === 8
            ? window.pako.inflateRaw(compressed)
            : null;

      if (!data) {
        throw new Error("Die Komprimierung der DOCX-Datei wird nicht unterstützt.");
      }
      files.set(fileName, decoder.decode(data));
      return files;
    }

    offset += 46 + fileNameLength + extraLength + commentLength;
  }

  return files;
}

function findEndOfCentralDirectory(view) {
  for (let offset = view.byteLength - 22; offset >= 0; offset -= 1) {
    if (view.getUint32(offset, true) === 0x06054b50) {
      return offset;
    }
  }
  throw new Error("Die DOCX-Datei wirkt beschädigt oder unvollständig.");
}

function xmlToPlainText(xml) {
  return cleanText(
    xml
      .replace(/<w:tab\/>/g, "\t")
      .replace(/<\/w:p>/g, "\n")
      .replace(/<\/w:tr>/g, "\n")
      .replace(/<[^>]+>/g, "")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
  );
}

function cleanText(text) {
  return text
    .replace(/\u00a0/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
