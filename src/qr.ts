// Desenho do QR code do link de configuração, sem Obsidian nem DOM (testável). Usa a biblioteca
// qrcode-generator (MIT, embutida desde o Vault Sync for Git 1.3.0): tudo é feito no aparelho, nada vai
// para um serviço externo. O resultado é só um caminho SVG com números e as letras M, h, v e z: o texto
// do link nunca vira marcação na tela.
import qrcode from "qrcode-generator";

/** Margem branca em volta (o padrão do QR pede 4 módulos para a câmera achar o código). */
const QUIET = 4;

export interface QrDrawing {
	/** Lado do quadro, em módulos, com a margem. */
	size: number;
	/** Um quadradinho por módulo escuro, num só caminho SVG. */
	d: string;
}

/**
 * Transforma o link num desenho de QR code, com correção de erro média (aguenta tela suja ou reflexo).
 * Devolve null para link vazio, valor que não é texto, ou link longo demais para caber num QR code
 * (muitos padrões de exclusão): aí a janela pede para copiar o link.
 */
export function qrPath(text: string): QrDrawing | null {
	if (typeof text !== "string" || !text) return null;
	let qr: ReturnType<typeof qrcode>;
	try {
		qr = qrcode(0, "M");
		// A biblioteca guarda só o byte baixo de cada caractere (acento e emoji sairiam trocados): passa os
		// bytes UTF-8 do texto, um por caractere, para o QR ler exatamente o link.
		let bytes = "";
		for (const b of new TextEncoder().encode(text)) bytes += String.fromCharCode(b);
		qr.addData(bytes, "Byte");
		qr.make();
	} catch {
		return null;
	}
	const n = qr.getModuleCount();
	let d = "";
	for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c + QUIET},${r + QUIET}h1v1h-1z`;
	return { size: n + QUIET * 2, d };
}
