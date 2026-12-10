# PORTEIRO — uploads (A11): PDF e imagem só do tipo esperado, conferindo o conteúdo de verdade.
# Uso (na raiz do projeto): python -m unittest seguranca/testes/arquivos_test.py
import importlib.util
import unittest
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[2]


def carregar(nome, arquivo):
    spec = importlib.util.spec_from_file_location(nome, RAIZ / arquivo)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


pdfs = carregar("processar_pdfs", "site/scripts/processar_pdfs.py")
painel = carregar("baixar_painel", "site/scripts/baixar_painel.py")


class PDFs(unittest.TestCase):
    def setUp(self):
        import pymupdf

        self.pymupdf = pymupdf

    def novo(self):
        d = self.pymupdf.open()
        d.new_page()
        return d

    def test_pdf_limpo_passa(self):
        self.assertIsNone(pdfs.conferir_pdf(self.novo()))

    def test_pdf_com_programa_escondido_e_bloqueado(self):
        d = self.novo()
        d.embfile_add("virus.exe", b"MZ\x90\x00 programa")
        self.assertIsNotNone(pdfs.conferir_pdf(d))

    def test_pdf_com_javascript_ao_abrir_e_bloqueado(self):
        d = self.novo()
        x = d.get_new_xref()
        d.update_object(x, "<</S/JavaScript/JS(app.alert(1))>>")
        d.xref_set_key(d.pdf_catalog(), "OpenAction", f"{x} 0 R")
        self.assertIsNotNone(pdfs.conferir_pdf(d))

    def test_pdf_que_abre_programa_e_bloqueado(self):
        d = self.novo()
        x = d.get_new_xref()
        d.update_object(x, "<</S/Launch/F(cmd.exe)>>")
        d.xref_set_key(d.pdf_catalog(), "OpenAction", f"{x} 0 R")
        self.assertIsNotNone(pdfs.conferir_pdf(d))


class Imagens(unittest.TestCase):
    def test_tipos_reais(self):
        self.assertEqual(painel.tipo_real_da_imagem(bytes([0xFF, 0xD8, 0xFF, 0xE0])), "jpg")
        self.assertEqual(painel.tipo_real_da_imagem(bytes([0x89]) + b"PNG\r\n\x1a\nxxxx"), "png")
        self.assertEqual(painel.tipo_real_da_imagem(b"GIF89a....."), "gif")
        self.assertEqual(painel.tipo_real_da_imagem(b"RIFF\x00\x00\x00\x00WEBPVP8 "), "webp")

    def test_html_disfarcado_de_imagem_e_recusado(self):
        for falso in (b"<html><script>alert(1)</script>", b"<svg onload=alert(1)>", b"MZ\x90\x00", b"%PDF-1.7"):
            self.assertIsNone(painel.tipo_real_da_imagem(falso), falso[:10])


if __name__ == "__main__":
    unittest.main()
