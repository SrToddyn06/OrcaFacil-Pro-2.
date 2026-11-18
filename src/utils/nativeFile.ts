import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

/**
 * Salvar/exportar arquivo que funciona DE VERDADE no APK.
 *
 * O jeito "de navegador" (link com download + blob:) não faz nada dentro do
 * WebView do Android: o app mostrava "baixado com sucesso" e nenhum arquivo
 * era criado. No APK, grava o arquivo pelo plugin Filesystem (pasta
 * Documentos/OrcaFacil) e abre a tela de compartilhar do Android, pra mandar
 * pro Drive, WhatsApp, e-mail ou salvar em Arquivos.
 */
export interface SaveFileResult {
  ok: boolean;
  where: string; // texto pra mostrar ao usuário
}

export async function saveAndShareTextFile(
  filename: string,
  content: string,
  mimeType: string,
  shareTitle = 'Arquivo do OrçaFácil Pro'
): Promise<SaveFileResult> {
  if (Capacitor.isNativePlatform()) {
    let uri = '';
    let where = '';
    try {
      const r = await Filesystem.writeFile({
        path: `OrcaFacil/${filename}`,
        data: content,
        directory: Directory.Documents,
        encoding: Encoding.UTF8,
        recursive: true,
      });
      uri = r.uri;
      where = `Documentos/OrcaFacil/${filename}`;
    } catch {
      // Sem permissão na pasta pública: grava no cache do app e entrega pelo compartilhar
      const r = await Filesystem.writeFile({
        path: filename,
        data: content,
        directory: Directory.Cache,
        encoding: Encoding.UTF8,
      });
      uri = r.uri;
      where = '';
    }

    try {
      await Share.share({
        title: shareTitle,
        dialogTitle: 'Salvar ou enviar o arquivo',
        files: [uri],
      });
      return { ok: true, where: where || 'enviado pelo compartilhar' };
    } catch {
      // Usuário fechou a tela de compartilhar: o arquivo continua salvo (se deu pra salvar em Documentos)
      return where ? { ok: true, where } : { ok: false, where: '' };
    }
  }

  // Navegador comum (preview do AI Studio / PC)
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  return { ok: true, where: `Downloads/${filename}` };
}

/** Copiar texto com plano B (o clipboard moderno às vezes falha no WebView). */
export async function copyTextSafe(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* tenta o jeito antigo */
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-1000px';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

/** Salva um arquivo binário (base64) — usado pros PDFs do jsPDF. */
export async function saveAndShareBase64File(
  filename: string,
  base64: string,
  mimeType: string,
  shareTitle = 'Arquivo do OrçaFácil Pro'
): Promise<SaveFileResult> {
  if (Capacitor.isNativePlatform()) {
    let uri = '';
    let where = '';
    try {
      const r = await Filesystem.writeFile({
        path: `OrcaFacil/${filename}`,
        data: base64,
        directory: Directory.Documents,
        recursive: true,
      });
      uri = r.uri;
      where = `Documentos/OrcaFacil/${filename}`;
    } catch {
      const r = await Filesystem.writeFile({ path: filename, data: base64, directory: Directory.Cache });
      uri = r.uri;
    }
    try {
      await Share.share({ title: shareTitle, dialogTitle: 'Salvar ou enviar o arquivo', files: [uri] });
      return { ok: true, where: where || 'enviado pelo compartilhar' };
    } catch {
      return where ? { ok: true, where } : { ok: false, where: '' };
    }
  }
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const url = URL.createObjectURL(new Blob([bytes], { type: mimeType }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  return { ok: true, where: `Downloads/${filename}` };
}

/** Salva um PDF do jsPDF funcionando no APK. */
export async function savePdfDoc(doc: { output: (t: 'datauristring') => string }, filename: string): Promise<SaveFileResult> {
  const dataUri = doc.output('datauristring');
  const base64 = dataUri.substring(dataUri.indexOf(',') + 1);
  return saveAndShareBase64File(filename, base64, 'application/pdf', filename);
}
