import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';

/**
 * Backup automático DE VERDADE (substitui a "sincronização com a nuvem", que era só animação).
 *
 * No celular, grava uma cópia completa dos dados em
 *   Documentos/OrcaFacil/backup-automatico/orcafacil_auto_AAAA-MM-DD.json
 * Uma por dia (a do dia é sobrescrita a cada alteração), guardando as últimas 10.
 * Essa pasta NÃO é apagada se o app for desinstalado, então dá pra restaurar
 * pelo "Importar / Restaurar" do Backup.
 */

const DIR = 'OrcaFacil/backup-automatico';
const LAST_KEY = 'orcafacil_last_auto_backup';
const KEEP = 10;

export interface AutoBackupInfo {
  at: string; // ISO
  path: string;
}

export function getLastAutoBackup(): AutoBackupInfo | null {
  try {
    const raw = localStorage.getItem(LAST_KEY);
    return raw ? (JSON.parse(raw) as AutoBackupInfo) : null;
  } catch {
    return null;
  }
}

export function isAutoBackupAvailable(): boolean {
  return Capacitor.isNativePlatform();
}

export async function writeAutoBackup(data: unknown): Promise<AutoBackupInfo | null> {
  if (!Capacitor.isNativePlatform()) return null;
  const d = new Date();
  const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const name = `orcafacil_auto_${day}.json`;
  await Filesystem.writeFile({
    path: `${DIR}/${name}`,
    data: JSON.stringify(data),
    directory: Directory.Documents,
    encoding: Encoding.UTF8,
    recursive: true,
  });

  // Mantém só os últimos arquivos
  try {
    const list = await Filesystem.readdir({ path: DIR, directory: Directory.Documents });
    const names = list.files
      .map((f: any) => (typeof f === 'string' ? f : f.name))
      .filter((n: string) => /^orcafacil_auto_\d{4}-\d{2}-\d{2}\.json$/.test(n))
      .sort();
    const extra = names.slice(0, Math.max(0, names.length - KEEP));
    for (const old of extra) {
      await Filesystem.deleteFile({ path: `${DIR}/${old}`, directory: Directory.Documents });
    }
  } catch {
    /* limpar antigos é opcional */
  }

  const info: AutoBackupInfo = { at: d.toISOString(), path: `Documentos/${DIR}/${name}` };
  try {
    localStorage.setItem(LAST_KEY, JSON.stringify(info));
  } catch {
    /* ignora */
  }
  return info;
}

/** Quanto do armazenamento do app (localStorage) está em uso, em KB. */
export function localStorageUsageKB(): number {
  let total = 0;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i) || '';
      total += k.length + (localStorage.getItem(k) || '').length;
    }
  } catch {
    /* ignora */
  }
  return Math.round((total * 2) / 1024); // UTF-16: 2 bytes por caractere
}
