# Gera a planilha modelo (Excel) para o cliente preencher com os devedores.
# Uso: python3 scripts/gerar-modelo-devedores.py web/public/modelo-devedores-acorly.xlsx
# A primeira aba ("Devedores") é a que o sistema importa; os cabeçalhos casam com src/core/csvImport.js.
import sys
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.comments import Comment

AZUL, AZUL_CLARO, CINZA = '0B1F4B', 'E8EFFF', 'F3F4F6'
COLUNAS = [
    # cabeçalho, largura, obrigatória, formato, dica
    ('Nome do devedor', 32, True, '@', 'Nome completo da pessoa ou razão social da empresa que deve.'),
    ('CPF/CNPJ', 20, False, '@', 'Só números ou com pontos. Pode ficar em branco se tiver WhatsApp, telefone ou e-mail.'),
    ('Tipo de pessoa', 14, False, '@', 'PF (pessoa física) ou PJ (empresa). Em branco: o sistema descobre pelo CPF/CNPJ.'),
    ('WhatsApp', 18, False, '@', 'Com DDD. Ex.: 71 99999-0000'),
    ('Telefone', 18, False, '@', 'Fixo ou outro celular, com DDD.'),
    ('E-mail', 30, False, '@', 'E-mail do devedor.'),
    ('Endereço', 36, False, '@', 'Rua, número, bairro, cidade/UF.'),
    ('Valor original', 16, True, '#,##0.00', 'Valor da dívida sem multa e juros. Ex.: 1250,00'),
    ('Multa', 12, False, '#,##0.00', 'Opcional. Valor em R$ (não em %).'),
    ('Juros', 12, False, '#,##0.00', 'Opcional. Valor em R$ (não em %).'),
    ('Vencimento', 14, True, 'DD/MM/YYYY', 'Data em que a dívida venceu. Ex.: 10/08/2026'),
    ('Número do título', 18, False, '@', 'Nota fiscal, contrato, boleto ou carnê. Ajuda a não duplicar.'),
    ('Descrição', 34, False, '@', 'O que é a dívida. Ex.: Mensalidade de agosto, Parcela 3/10.'),
]
LINHAS = 500

wb = Workbook()
ws = wb.active
ws.title = 'Devedores'
borda = Border(bottom=Side(style='thin', color='CBD5E1'))
for i, (cab, larg, obrig, fmt, dica) in enumerate(COLUNAS, start=1):
    c = ws.cell(row=1, column=i, value=cab)
    c.font = Font(bold=True, color='FFFFFF')
    c.fill = PatternFill('solid', fgColor=AZUL if obrig else '3B5BDB')
    c.alignment = Alignment(horizontal='center', vertical='center', wrap_text=True)
    c.comment = Comment(('OBRIGATÓRIO. ' if obrig else '') + dica, 'Acorly')
    ws.column_dimensions[c.column_letter].width = larg
    for r in range(2, LINHAS + 2):
        ws.cell(row=r, column=i).number_format = fmt
ws.row_dimensions[1].height = 30
ws.freeze_panes = 'B2'
ws.auto_filter.ref = f'A1:{ws.cell(row=1, column=len(COLUNAS)).column_letter}1'

dv = DataValidation(type='list', formula1='"PF,PJ"', allow_blank=True, showErrorMessage=True, errorTitle='Tipo de pessoa', error='Use PF (pessoa física) ou PJ (empresa).')
ws.add_data_validation(dv); dv.add(f'C2:C{LINHAS + 1}')
for col in ('H', 'I', 'J'):
    v = DataValidation(type='decimal', operator='greaterThanOrEqual', formula1='0', allow_blank=True, showErrorMessage=True, errorTitle='Valor', error='Digite só o número, em reais. Ex.: 1250,00')
    ws.add_data_validation(v); v.add(f'{col}2:{col}{LINHAS + 1}')
vd = DataValidation(type='date', operator='greaterThan', formula1='1', allow_blank=True, showErrorMessage=True, errorTitle='Vencimento', error='Digite uma data. Ex.: 10/08/2026')
ws.add_data_validation(vd); vd.add(f'K2:K{LINHAS + 1}')

# Aba de instruções (não é importada)
ins = wb.create_sheet('Como preencher')
ins.column_dimensions['A'].width = 4
ins.column_dimensions['B'].width = 110
texto = [
    ('Planilha de devedores · Acorly', 'titulo'),
    ('Preencha a aba "Devedores" (a primeira): uma linha para cada dívida. Depois envie o arquivo do jeito que estiver, em .xlsx mesmo.', None),
    ('', None),
    ('Colunas obrigatórias (cabeçalho azul-escuro)', 'sub'),
    ('• Nome do devedor  • Valor original  • Vencimento', None),
    ('• E pelo menos um contato: WhatsApp, Telefone ou E-mail (o CPF/CNPJ pode ficar em branco se você não tiver).', None),
    ('', None),
    ('Dicas', 'sub'),
    ('• O mesmo devedor com várias dívidas (mensalidades, parcelas): repita o nome e o CPF em cada linha. O sistema junta tudo no cadastro dele.', None),
    ('• Valores em reais, sem "R$": 1250,00. Multa e juros também em reais (não em %). Se não souber, deixe em branco.', None),
    ('• Datas no formato 10/08/2026.', None),
    ('• Não apague nem renomeie os cabeçalhos da primeira linha. Pode deixar colunas opcionais vazias.', None),
    ('• Não junte células nem coloque totais no final da planilha.', None),
    ('', None),
    ('Exemplo de preenchimento', 'sub'),
]
r = 1
for t, estilo in texto:
    c = ins.cell(row=r, column=2, value=t)
    c.alignment = Alignment(wrap_text=True, vertical='top')
    if estilo == 'titulo': c.font = Font(bold=True, size=16, color=AZUL)
    elif estilo == 'sub': c.font = Font(bold=True, size=12, color=AZUL)
    r += 1
ex = wb.create_sheet('Exemplo')
exemplos = [
    ['Maria da Silva', '529.982.247-25', 'PF', '71 99999-0000', '71 3333-4444', 'maria@email.com', 'Rua das Flores, 10, Centro, Salvador/BA', 850.00, 17.00, 8.50, '05/08/2026', 'CONTRATO-120', 'Mensalidade de agosto'],
    ['Maria da Silva', '529.982.247-25', 'PF', '71 99999-0000', '71 3333-4444', 'maria@email.com', 'Rua das Flores, 10, Centro, Salvador/BA', 850.00, '', '', '05/09/2026', 'CONTRATO-120', 'Mensalidade de setembro'],
    ['Comércio Exemplo Ltda', '11.222.333/0001-81', 'PJ', '', '71 3222-1100', 'financeiro@exemplo.com.br', '', 4300.00, '', '', '20/07/2026', 'NF 4512', 'Nota fiscal 4512'],
    ['João Souza', '', '', '71 98888-7777', '', '', '', 99.90, '', '', '10/09/2026', '', 'Plano mensal (sem CPF: tudo bem)'],
]
for i, (cab, larg, obrig, fmt, dica) in enumerate(COLUNAS, start=1):
    c = ex.cell(row=1, column=i, value=cab)
    c.font = Font(bold=True, color='FFFFFF'); c.fill = PatternFill('solid', fgColor='64748B')
    ex.column_dimensions[c.column_letter].width = larg
for r, linha in enumerate(exemplos, start=2):
    for i, v in enumerate(linha, start=1):
        c = ex.cell(row=r, column=i, value=v)
        if isinstance(v, float): c.number_format = '#,##0.00'
ins.cell(row=len(texto) + 1, column=2, value='Veja a aba "Exemplo" (ela não é importada; serve só de referência).')
wb.active = 0
wb.save(sys.argv[1])
print('ok', sys.argv[1])
