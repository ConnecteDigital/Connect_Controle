#!/usr/bin/env python3
"""
Importa o histórico do sistema antigo (relatórios exportados por base).

Entradas (de uma base, ex.: Bauru):
  --os        PDFs "Relatório de Ordens de Serviço" (um por ano; vários)
  --clientes  CSV "Clientes exportados" (Nome;Telefone;E-mail;Endereço)

Saída: um .sql re-executável (apaga a importação anterior da mesma base,
marcada em chamados.origem_importacao = 'sistema_antigo:<base>:<ano>').

Regras combinadas com o dono:
  - OS com valor vira chamado executado com a OS dentro. OS zerada (visita
    aprovada sem serviço fechado): até 30 dias → agendado; mais antiga →
    orçamento "sem valor no sistema antigo (orçamento não aprovado)".
  - Status: Finalizado/sem status → executado e pago; Pagamento Pendente /
    Aberto → executado e pendente; Cancelado → chamado cancelado (sem OS; o
    valor fica nas observações, fora do faturado).
  - Responsável "Terceirizado ..." → chamado terceirizado: valor do serviço =
    total dos serviços; a parte da empresa = valor final da OS.
  - Praça: pela filial da OS; sem filial, pelo DDD/cidade do cliente; senão a
    praça padrão da base. Recife e Londrina eram bases e entram como praças
    inativas (só histórico).
  - Cliente: pela lista de clientes (casado por nome), sem duplicar telefone.

Uso:
  python3 scripts/importar_sistema_antigo.py --base bauru --praca-padrao "Interior de SP" \
      --marca SOS --os a.pdf b.pdf --clientes clientes.csv --saida /tmp/bauru.sql
"""
from __future__ import annotations

import argparse
import re
import subprocess
import sys
import unicodedata
from collections import Counter, defaultdict

# ----------------------------------------------------------------- utilidades


def norm(s: str | None) -> str:
    s = unicodedata.normalize('NFD', s or '')
    s = ''.join(c for c in s if unicodedata.category(c) != 'Mn')
    return re.sub(r'\s+', ' ', s).strip().lower()


def br(v: str | None) -> float | None:
    """'1.231,20' → 1231.2"""
    if not v:
        return None
    return float(v.replace('.', '').replace(',', '.'))


def qtd(v: str) -> float:
    """quantidade vem como '5.4' ou '2' (ponto decimal) ou '350,00'."""
    v = v.strip()
    if ',' in v:
        return br(v) or 0
    try:
        return float(v)
    except ValueError:
        return 0


def q(v) -> str:
    if v is None:
        return 'null'
    if isinstance(v, bool):
        return 'true' if v else 'false'
    if isinstance(v, (int, float)):
        return repr(round(v, 2))
    return "'" + str(v).replace("'", "''") + "'"


def titulo(s: str) -> str:
    pequenas = {'da', 'de', 'do', 'das', 'dos', 'e'}
    return ' '.join(p if p in pequenas else p.capitalize() for p in s.lower().split())


# ----------------------------------------------------------------- OS (PDF)

ITEM_INI = re.compile(r'^(?P<desc>.*?)\s{2,}(?P<unit>[\d.]+,\d\d)\s*×\s*(?P<q>[\d.,]+)\s*=\s*(?P<tot>[\d.]+,\d\d)?\s*$')
ITEM_TOT = re.compile(r'^(?P<desc>.*?)\s{2,}(?P<tot>[\d.]+,\d\d)\s*$')
SO_TOT = re.compile(r'^\s*(?P<tot>[\d.]+,\d\d)\s*$')


def pdf_texto(caminho: str) -> str:
    return subprocess.run(['pdftotext', '-layout', caminho, '-'], check=True, capture_output=True, text=True).stdout


def ler_os(texto: str) -> list[dict]:
    blocos: list[dict] = []
    atual: dict | None = None
    secao = None  # 'servicos' | 'produtos' enquanto lê itens
    for bruta in texto.splitlines():
        s = bruta.strip()
        if not s or s.startswith(('Relatório de Ordens', 'Data da geração', 'Período dos dados', 'Qtd. de ordens')):
            continue
        m = re.match(r'Status:\s*(.+)', s)
        if m:
            atual = {'status': m.group(1).strip(), 'itens': [], 'texto': []}
            blocos.append(atual)
            secao = None
            continue
        m = re.match(r'Série/Número:\s*(\S+)\s+Data:\s*(\d\d)/(\d\d)/(\d{4})', s)
        if m:
            if atual is None or 'numero' in atual:
                atual = {'status': None, 'itens': [], 'texto': []}
                blocos.append(atual)
            atual['numero'] = m.group(1)
            atual['data'] = f'{m.group(4)}-{m.group(3)}-{m.group(2)}'
            secao = None
            continue
        if atual is None:
            continue  # totais gerais do relatório
        m = re.match(r'Total dos (serviços|produtos) \(', s)
        if m:
            secao = m.group(1)
            continue
        m = re.match(r'Total dos (serviços|produtos):\s*([\d.,]+)', s)
        if m:
            atual['total_' + m.group(1)] = br(m.group(2))
            secao = None
            continue
        m = re.match(r'Valor total:\s*([\d.,]+)', s)
        if m:
            atual['valor_total'] = br(m.group(1))
            continue
        hit = False
        for k, rx in (('responsavel', r'Responsável:\s*(.*)'), ('cliente', r'Cliente:\s*(.*)'), ('fornecedor', r'Fornecedor:\s*(.*)')):
            m = re.match(rx, s)
            if m:
                atual[k] = m.group(1).strip()
                hit = True
        if hit:
            secao = None
            continue
        if secao:
            linha = bruta.rstrip()
            mi = ITEM_INI.match(linha.strip())
            if mi:
                atual['itens'].append({'desc': [mi.group('desc').strip()], 'unit': br(mi.group('unit')), 'q': qtd(mi.group('q')),
                                       'total': br(mi.group('tot')), 'secao': secao})
                continue
            it = atual['itens'][-1] if atual['itens'] else None
            mt = ITEM_TOT.match(linha.strip()) or SO_TOT.match(linha.strip())
            if it is not None and it['total'] is None and mt:
                d = mt.groupdict().get('desc')
                if d:
                    it['desc'].append(d.strip())
                it['total'] = br(mt.group('tot'))
                continue
            if it is not None:
                it['desc'].append(linha.strip())
            else:
                atual['texto'].append(linha.strip())
    for b in blocos:
        forn = b.get('fornecedor') or ''
        m = re.match(r'(.*?)\s*Empresas Parceiras:\s*(.*)', forn)
        b['filial'] = (m.group(1) if m else forn).strip()
        for it in b['itens']:
            it['desc'] = re.sub(r'\s+', ' ', ' '.join(it['desc'])).strip()
            if it['total'] is None:
                it['total'] = round(it['unit'] * it['q'], 2)
    return blocos


# ----------------------------------------------------------------- clientes (CSV)

END_GOOGLE = re.compile(
    r'^(?P<rua>[^,]+),\s*(?P<num>[^,]+?)\s+-\s+(?P<bairro>[^,]+),\s*(?P<cidade>[^,]+?)\s+-\s+(?P<uf>[A-Z]{2})(?:,\s*(?P<cep>\d{5}-?\d{3}))?(?P<resto>.*)$')


def ler_clientes(caminho: str) -> list[dict]:
    linhas = open(caminho, encoding='utf-8-sig').read().splitlines()
    registros, buf = [], ''
    for ln in linhas[1:]:
        buf = f'{buf} {ln}'.strip() if buf else ln
        if buf.count(';') >= 3:
            registros.append(buf)
            buf = ''
    if buf:
        registros.append(buf)
    out = []
    for r in registros:
        nome, tel, email, end = (r.split(';', 3) + ['', '', ''])[:4]
        nome = re.sub(r'\s+', ' ', nome).strip()
        if not nome:
            continue
        c = {'nome': nome, 'telefone': tel.strip() or None, 'email': email.strip() or None, 'endereco': end.strip() or None}
        m = END_GOOGLE.match(c['endereco'] or '')
        if m:
            c.update(logradouro=m['rua'].strip(), numero=m['num'].strip(), bairro=m['bairro'].strip(), cidade=m['cidade'].strip(),
                     uf=m['uf'], cep=m['cep'], complemento=m['resto'].strip(' -,') or None)
        else:
            c['logradouro'] = c['endereco']
            mu = re.search(r'\b([A-Z]{2})\b(?:,\s*\d{5}-?\d{3})?\s*$', c['endereco'] or '')
            c['uf'] = mu.group(1) if mu else None
            mc = re.search(r'(\d{5}-?\d{3})', c['endereco'] or '')
            c['cep'] = mc.group(1) if mc else None
        mddd = re.search(r'\((\d\d)\)', c['telefone'] or '')
        c['ddd'] = mddd.group(1) if mddd else None
        out.append(c)
    return out


# ----------------------------------------------------------------- regras

FILIAL_PRACA = [
    (r'CABO FRIO', 'Cabo Frio'),
    (r'RIO DE JANEIRO', 'Rio de Janeiro'),
    (r'BAURU|JA[UÚ]|FRANCA|MAR[IÍ]LIA|LEN[CÇ]', 'Interior de SP'),
    (r'JO[AÃ]O P', 'João Pessoa'),
    (r'RECIFE', 'Recife'),
    (r'LONDRINA', 'Londrina'),
    (r'SALVADOR', 'Salvador'),
    (r'CUI[AÁ]B', 'Cuiabá'),
    (r'PETR[OÓ]POLIS', 'Petrópolis'),
    (r'JUIZ DE FORA', 'Juiz de Fora'),
    (r'VILA VELHA|VIT[OÓ]RIA|SERRA|CARIACICA', 'Vila Velha'),
]
# só as bases que aparecem neste sistema; outros DDDs ficam na praça padrão
# (cliente de fora atendido pela base, ou serviço terceirizado)
DDD_PRACA = {
    **{d: 'Interior de SP' for d in ('14', '15', '16', '17', '18', '19')},
    '81': 'Recife', '87': 'Recife', '83': 'João Pessoa', '43': 'Londrina', '44': 'Londrina',
    '71': 'Salvador', '27': 'Vila Velha', '28': 'Vila Velha',
}
PRACAS_NOVAS = {'Recife': 'PE', 'Londrina': 'PR', 'Salvador': 'BA', 'Cabo Frio': 'RJ'}  # bases antigas: entram inativas
TERC = re.compile(r'te\w{0,3}ceir|terceiro|terceri|tercer?izad', re.I)


# cidade do cliente que tem praça própria (ex.: a Baixada atende Petrópolis,
# mas na rede Petrópolis é outra praça)
CIDADE_PRACA = {'petropolis': 'Petrópolis'}


def praca_da_os(o: dict, cli: dict | None, padrao: str) -> str:
    if cli:
        cidade = norm(cli.get('cidade'))
        # só a cidade de Petrópolis-RJ (Cuiabá tem o bairro "Jardim Petrópolis")
        if cidade in CIDADE_PRACA and (cli.get('uf') or 'RJ') == 'RJ':
            return CIDADE_PRACA[cidade]
        if not cidade and re.search(r'petropolis\s*[-,/]\s*rj', norm(cli.get('endereco'))):
            return 'Petrópolis'
    f = o.get('filial') or ''
    for rx, praca in FILIAL_PRACA:
        if re.search(rx, f, re.I):
            return praca
    if cli and cli.get('ddd') in DDD_PRACA:
        return DDD_PRACA[cli['ddd']]
    return padrao


def separa_responsavel(r: str | None) -> tuple[str | None, str | None]:
    """'Técnico Marcos e Daniel-Atendente Marcela' → ('Marcos', 'Marcela')"""
    if not r:
        return None, None
    partes = re.split(r'[-,–]?\s*\batendente\b\s*', r, maxsplit=1, flags=re.I)
    tec = partes[0]
    atend = partes[1].strip(' .-') if len(partes) > 1 else None
    tec = re.sub(r'^([Tt][eéEÉ][cC][nN][iI][cC][oO])(?=[A-ZÁ-Ú])', r'\1 ', tec.strip())  # "TécnicoMarcos"
    tec = re.sub(r'^[\s:.-]*(?:gerente\s+)?(?:t[eé]c\w{0,4}c?o?s?|tec\w*|tenico)\b\.?', '', tec, flags=re.I).strip(' .:-')
    tec = re.sub(r'\s*-?\s*\b(r[aá]pido|pre[cç]o bom|sos)\b.*$', '', tec, flags=re.I).strip(' .:-')
    if re.search(r'\b(ficha|recibo|cliente|errad)', tec, re.I):
        tec = ''
    primeiro = re.split(r'\s+e\s+|/|,|&|\s*-\s*', tec, flags=re.I)[0].strip(' .-') if tec else ''
    primeiro = re.sub(r'\s*\b(ajudante|auxiliar)\b.*$', '', primeiro, flags=re.I).strip()
    return (titulo(primeiro) if primeiro else None), (titulo(atend) if atend else None)


def problema_de(desc: str) -> str | None:
    m = re.search(r'tubula[çc][ãa]o\s+(?:d[aoe]s?\s+)?(.+?)(?:,|\s+mediante|\s+no equipamento|\s+da [aá]rea|$)', desc, re.I)
    if not m:
        return None
    p = re.sub(r'\s+', ' ', m.group(1)).strip(' .')
    return p[:1].upper() + p[1:60] if p else None


# ----------------------------------------------------------------- principal


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--base', required=True)
    ap.add_argument('--praca-padrao', required=True)
    ap.add_argument('--marca', default='SOS')
    ap.add_argument('--empresa', default='sos-desentupidora')
    ap.add_argument('--os', nargs='+', required=True)
    ap.add_argument('--clientes')
    ap.add_argument('--saida', required=True)
    ap.add_argument('--planilha-json', help='chamados já importados da planilha (id, os_legado, data_contato, nome_contato, marca, status, aba) para cruzar')
    ap.add_argument('--praca-planilha', default='', help='só casa pelo nº da OS com chamados desta praça (as abas de praças diferentes podem ter o mesmo nome)')
    ap.add_argument('--abas-planilha', default='', help='trecho do nome das abas cujo nº de OS é deste sistema (ex.: NORTE)')
    ap.add_argument('--marca-historico', help='nome curto de uma marca "histórico" (inativa) para OS antigas sem marca; as recentes ficam "a confirmar"')
    ap.add_argument('--marca-a-confirmar', action='store_true', help='OS que não estão na planilha entram com "marca a confirmar"')
    ap.add_argument('--tecnicos-na-praca-padrao', action='store_true', help='técnicos da base ficam na praça padrão mesmo quando a OS vai para outra praça')
    ap.add_argument('--tecnico-primeiro-nome', action='store_true', help='técnico só pelo primeiro nome (como na planilha)')
    ap.add_argument('--hoje', default=None, help='yyyy-mm-dd (padrão: hoje); OS zerada até 30 dias antes vira agendado')
    a = ap.parse_args()

    ordens = []
    for f in a.os:
        texto = pdf_texto(f) if f.lower().endswith('.pdf') else open(f, encoding='utf-8').read()
        ordens += ler_os(texto)
    clientes = ler_clientes(a.clientes) if a.clientes else []
    por_nome = {}
    for c in clientes:
        por_nome.setdefault(norm(c['nome']), c)

    import datetime as _dt
    hoje = _dt.date.fromisoformat(a.hoje) if a.hoje else _dt.date.today()
    limite_agenda = (hoje - _dt.timedelta(days=30)).isoformat()
    rel = Counter()
    valores = defaultdict(float)

    # ---- cruzamento com a planilha (mesmo período já importado)
    planilha = []
    if a.planilha_json:
        import json
        bruto = json.load(open(a.planilha_json, encoding='utf-8'))
        planilha = bruto[0]['json_agg'] if bruto and isinstance(bruto[0], dict) and 'json_agg' in bruto[0] else bruto
    por_num = defaultdict(list)
    for p in planilha:
        d = re.sub(r'\D', '', p.get('os_legado') or '')
        if d and a.abas_planilha.lower() in (p.get('aba') or '').lower() and (not a.praca_planilha or p.get('praca') == a.praca_planilha):
            por_num[int(d)].append(p)
    usados = set()

    def dias(x: str, y: str) -> int:
        import datetime as _d
        return abs((_d.date.fromisoformat(x) - _d.date.fromisoformat(y)).days)

    def parecido(n1: str | None, n2: str | None) -> bool:
        a1, a2 = norm(n1).split(), norm(n2).split()
        return bool(a1 and a2) and (a1[0][:5] == a2[0][:5] or norm(n1)[:8] == norm(n2)[:8])

    def casa(o: dict) -> dict | None:
        n = int(re.sub(r'\D', '', o['numero']) or 0)
        cands = [p for p in por_num.get(n, []) if p['id'] not in usados and dias(p['data_contato'], o['data']) <= 31
                 and (dias(p['data_contato'], o['data']) <= 7 or parecido(p['nome_contato'], o.get('cliente')))]
        cands.sort(key=lambda p: (not parecido(p['nome_contato'], o.get('cliente')), dias(p['data_contato'], o['data'])))
        if not cands:
            cands = [p for p in planilha if p['id'] not in usados and dias(p['data_contato'], o['data']) <= 5 and norm(p['nome_contato'])[:10] == norm(o.get('cliente'))[:10]]
        if cands:
            usados.add(cands[0]['id'])
            return cands[0]
        return None
    emp = f"(select id from public.empresas where slug = {q(a.empresa)})"
    marca = f"(select id from public.marcas where nome_curto = {q(a.marca)} and empresa_id = {emp})"
    sql = [f'-- Importação do sistema antigo: base {a.base} ({len(ordens)} OS, {len(clientes)} clientes)', 'begin;',
           f"delete from public.chamados where origem_importacao like {q('sistema_antigo:' + a.base + ':%')};"]

    # praças antigas (inativas) + site da marca
    for nome, uf in PRACAS_NOVAS.items():
        sql.append(f"insert into public.pracas (empresa_id, nome, uf, ativo, ordem) select {emp}, {q(nome)}, {q(uf)}, false, 90 "
                   f"where not exists (select 1 from public.pracas where empresa_id = {emp} and nome = {q(nome)});")
        # site ativo (entra no resumo do painel); a praça inativa some do seletor e do novo chamado
        sql.append(f"insert into public.sites (empresa_id, praca_id, marca_id, ativo) select {emp}, p.id, {marca}, true "
                   f"from public.pracas p where p.empresa_id = {emp} and p.nome = {q(nome)} on conflict (praca_id, marca_id) do nothing;")

    if a.marca_historico:
        sql.append(f"insert into public.marcas (empresa_id, nome, nome_curto, cor, ordem, ativo) select {emp}, {q(a.marca_historico + ' (sem marca)')}, "
                   f"{q(a.marca_historico)}, '#a7a197', 99, false where not exists (select 1 from public.marcas where empresa_id = {emp} and nome_curto = {q(a.marca_historico)});")
        sql.append(f"insert into public.sites (empresa_id, praca_id, marca_id, ativo) select {emp}, p.id, m.id, true from public.pracas p, public.marcas m "
                   f"where p.empresa_id = {emp} and m.empresa_id = {emp} and m.nome_curto = {q(a.marca_historico)} on conflict (praca_id, marca_id) do nothing;")
    # clientes (sem duplicar telefone; sem telefone, sem duplicar nome)
    for c in clientes:
        cols = 'empresa_id, nome, telefone, cep, logradouro, numero, complemento, bairro, cidade, uf, observacoes'
        vals = ', '.join([emp, q(c['nome']), q(c['telefone']), q(c.get('cep')), q(c.get('logradouro')), q(c.get('numero')),
                          q(c.get('complemento')), q(c.get('bairro')), q(c.get('cidade')), q(c.get('uf')),
                          q(f'Importado do sistema antigo ({a.base})')])
        if c['telefone']:
            sql.append(f"insert into public.clientes ({cols}) select {vals} where not exists (select 1 from public.clientes "
                       f"where empresa_id = {emp} and telefone_norm = public.normaliza_telefone({q(c['telefone'])}));")
        else:
            sql.append(f"insert into public.clientes ({cols}) select {vals} where not exists (select 1 from public.clientes "
                       f"where empresa_id = {emp} and public.normaliza_texto(nome) = public.normaliza_texto({q(c['nome'])}));")
        rel['clientes na lista'] += 1

    # nomes de técnico: "Edpo Azevedo" vira "Edpo" quando é o único Edpo com
    # sobrenome; "Daniel Marcelo" (duas pessoas) vira "Daniel"
    brutos = Counter()
    for o in ordens:
        r = o.get('responsavel')
        if r and not TERC.search(r):
            t, _ = separa_responsavel(r)
            if t:
                brutos[t] += 1
    sozinhos = {n for n in brutos if ' ' not in n}
    variantes = defaultdict(set)
    for n in brutos:
        if ' ' in n:
            variantes[n.split()[0]].add(n)

    def dist(x: str, y: str) -> int:
        prev = list(range(len(y) + 1))
        for i, cx in enumerate(x, 1):
            cur = [i]
            for j, cy in enumerate(y, 1):
                cur.append(min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (cx != cy)))
            prev = cur
        return prev[-1]

    # erros de digitação do mesmo nome ("Blendom", "Guilheme", "Andersin") viram o mais usado
    primeiros = Counter()
    for n, k in brutos.items():
        primeiros[re.sub(r'[^\wÀ-ú]', '', n.split()[0])] += k
    canonico = {}
    for n in sorted(primeiros, key=lambda x: -primeiros[x]):
        alvo = next((c for c in set(canonico.values()) if len(n) >= 4 and n[0].lower() == c[0].lower()
                     and dist(norm(n), norm(c)) <= (2 if len(n) >= 6 else 1)), None)
        canonico[n] = alvo or n

    def limpa_tec(t: str | None) -> str | None:
        if not t:
            return None
        if re.match(r'^(empresa|cliente|ficha)\b', t, re.I):
            return None
        p0 = re.sub(r'[^\wÀ-ú]', '', t.split()[0])
        if norm(p0) in ('tres', 'dois', 'tenico', 'tecnico', 'tecnicos', 'ajudante'):
            return None
        t = ' '.join([canonico.get(p0, p0)] + t.split()[1:])
        t = re.sub(r'^Gerente\s+', '', t.replace('Raymundo', 'Raimundo').replace('Edmar', 'Edimar').replace('Maick', 'Mayck').replace('Epdo', 'Edpo'))
        t = {'Marllo': 'Marllos', 'Mallos': 'Marllos', 'Marlos': 'Marllos', 'Vagne': 'Vagner', 'Fabio': 'Fábio'}.get(t.split()[0], t.split()[0]) + (' ' + ' '.join(t.split()[1:]) if len(t.split()) > 1 else '') if t else t
        p = t.split()
        if a.tecnico_primeiro_nome:
            return p[0]
        if len(p) > 1 and (p[1] in sozinhos or (p[0] in sozinhos and len(variantes[p[0]]) == 1)):
            return p[0]
        return ' '.join(p[:2])

    fim_cabecalho = len(sql)
    tecnicos = set()
    for o in ordens:
        cli = por_nome.get(norm(o.get('cliente')))
        praca = praca_da_os(o, cli, a.praca_padrao)
        resp = o.get('responsavel')
        terc = bool(resp and TERC.search(resp))
        tec, atend = separa_responsavel(None if terc else resp)
        tec = limpa_tec(tec)
        if terc:
            _, atend = separa_responsavel(resp)
        praca_tec = a.praca_padrao if a.tecnicos_na_praca_padrao else praca
        if tec:
            tecnicos.add((praca_tec, tec))
        vt = o.get('valor_total') or 0.0
        ts = (o.get('total_serviços') or 0.0) + (o.get('total_produtos') or 0.0)
        st = (o.get('status') or '').lower()
        ano = o['data'][:4]
        desc_itens = ' | '.join(f"{i['desc']} ({i['q']:g} × {i['unit']:.2f} = {i['total']:.2f})" for i in o['itens'])
        obs = '\n'.join(x for x in [
            f"OS {o['numero']} do sistema antigo ({o.get('status') or 'sem status'})",
            f'Responsável: {resp}' if resp else None,
            f"Filial: {o['filial']}" if o.get('filial') else None,
            desc_itens or None,
            ' '.join(o['texto']) or None,
        ] if x)
        problema = problema_de(o['itens'][0]['desc']) if o['itens'] else None

        cli_sql = (f"(select id from public.clientes where empresa_id = {emp} and "
                   + (f"telefone_norm = public.normaliza_telefone({q(cli['telefone'])})" if cli and cli['telefone']
                      else f"public.normaliza_texto(nome) = public.normaliza_texto({q(o.get('cliente') or '')})")
                   + " limit 1)")
        dica = ' '.join(filter(None, [resp, ' '.join(o['texto'])]))
        marca_dica = 'Rápido' if re.search(r'r[aá]pido|pre[cç]o bom', dica, re.I) else 'SOS' if re.search(r'\bsos\b', dica, re.I) else None
        historico = bool(a.marca_historico) and not marca_dica and o['data'] < limite_agenda
        marca_hist_sql = f"(select id from public.marcas where nome_curto = {q(a.marca_historico)} and empresa_id = {emp})" if a.marca_historico else 'null'
        par = casa(o) if planilha else None
        if par:
            rel[f"já na planilha ({par['marca']})"] += 1
            pid = q(par['id'])
            ja = f"OS {o['numero']} do sistema antigo"
            if cli:  # planilha não tinha telefone/endereço: completa pela lista de clientes
                sql.append(f"update public.chamados set cliente_id = coalesce(cliente_id, {cli_sql}), telefone = coalesce(telefone, {q(cli['telefone'])}), "
                           f"cep = coalesce(cep, {q(cli.get('cep'))}), logradouro = coalesce(logradouro, {q(cli.get('logradouro'))}), "
                           f"numero_endereco = coalesce(numero_endereco, {q(cli.get('numero'))}), complemento = coalesce(complemento, {q(cli.get('complemento'))}), "
                           f"bairro = coalesce(bairro, {q(cli.get('bairro'))}), cidade = coalesce(cidade, {q(cli.get('cidade'))}), uf = coalesce(uf, {q(cli.get('uf'))}) "
                           f"where id = {pid};")
                rel['planilha completada com telefone/endereço'] += 1
            sql.append(f"update public.chamados set os_legado = {q(o['numero'])}, problema = coalesce(problema, {q(problema)}), "
                       f"observacoes = case when coalesce(observacoes, '') like {q('%' + ja + '%')} then observacoes "
                       f"else concat_ws(E'\\n', observacoes, {q(obs)}) end where id = {pid};")
            if vt > 0 and not terc and st != 'cancelado':
                rel[f"planilha {par['status']} → executado com a OS do sistema"] += 1
                pago = st not in ('pagamento pendente', 'aberto')
                itens = [i for i in o['itens'] if i['total']]
                soma = round(sum(i['total'] for i in itens), 2)
                if soma < vt:
                    itens.append({'desc': 'Diferença lançada no sistema antigo', 'q': 1, 'unit': round(vt - soma, 2), 'total': round(vt - soma, 2)})
                    soma = vt
                desconto = round(soma - vt, 2) if itens else 0
                sub = soma if itens else vt
                linhas_itens = []
                for n, i in enumerate(itens):
                    qq, uu = (i['q'], i['unit']) if round(i['q'] * i['unit'], 2) == round(i['total'], 2) else (1, i['total'])
                    linhas_itens.append(f"({q(i['desc'][:500])}, {q(qq)}, {q(uu)}, {n})")
                cte = ''
                if linhas_itens:
                    cte = (", it as (insert into public.os_itens (os_id, descricao, quantidade, valor_unitario, ordem) "
                           "select os.id, v.d, v.q, v.u, v.o from os, (values " + ', '.join(linhas_itens) + ") v(d, q, u, o) returning 1)")
                tec_par = (f"(select id from public.tecnicos where empresa_id = {emp} and praca_id = (select id from public.pracas where nome = {q(praca_tec)} and empresa_id = {emp}) "
                           f"and public.normaliza_texto(nome) = public.normaliza_texto({q(tec)}) limit 1)") if tec else 'null'
                sql.append(f"delete from public.ordens_servico where chamado_id = {pid};")
                sql.append(f"with os as (insert into public.ordens_servico (chamado_id, data_execucao, tecnico_id, subtotal, desconto, status_pagamento, observacoes) "
                           f"values ({pid}, {q(o['data'])}, coalesce({tec_par}, (select tecnico_id from public.chamados where id = {pid})), {q(sub)}, {q(desconto)}, "
                           f"{q('pago' if pago else 'pendente')}, {q('Importada do sistema antigo · OS ' + o['numero'])}) returning id){cte} select 1;")
                valores[f'{ano} faturado (OS)'] += vt
            else:
                rel[f"planilha {par['status']} mantida (sistema {'zerada' if not vt else o.get('status') or 'terc'})"] += 1
            valores[f'{ano} total do sistema antigo'] += vt
            continue

        zerada = vt == 0 and not terc
        if st == 'cancelado':
            status = 'cancelado'
        elif terc:
            status = 'terceirizado'
        elif zerada and o['data'] >= limite_agenda:
            status = 'agendado'  # visita aprovada, serviço ainda não finalizado
        elif zerada:
            status = 'orcamento'  # passou o orçamento e o cliente não aprovou
        else:
            status = 'executado'

        praca_sql = f"(select id from public.pracas where nome = {q(praca)} and empresa_id = {emp})"
        tec_sql = (f"(select id from public.tecnicos where empresa_id = {emp} and praca_id = (select id from public.pracas where nome = {q(praca_tec)} and empresa_id = {emp}) "
                   f"and public.normaliza_texto(nome) = public.normaliza_texto({q(tec)}) limit 1)") if tec else 'null'
        valor_terc, pct = None, 50
        if status == 'terceirizado':
            valor_terc = ts or vt or None
            pct = round(min(max(vt / ts * 100, 0), 100), 2) if ts else (100 if vt else 50)
        cols = ('marca_a_confirmar, agendado_data, empresa_id, praca_id, marca_id, canal, data_contato, hora_contato, nome_contato, telefone, cep, logradouro, '
                'numero_endereco, complemento, bairro, cidade, uf, problema, status, motivo_obs, parceiro, valor_terceirizado, '
                'percentual_terceirizado, observacoes, os_legado, atendente_nome, origem_importacao, cliente_id')
        vals = ', '.join([
            # "a confirmar" só faz sentido onde a praça tem mais de um site
            (f"({q(bool(a.marca_a_confirmar) and not marca_dica and not historico)} and (select count(*) from public.sites s join public.marcas m on m.id = s.marca_id where s.praca_id = {praca_sql} and m.ativo) > 1)"),
            q(o['data']) if status == 'agendado' else 'null', emp, praca_sql,
            # marca desejada se a praça tiver esse site; senão a primeira marca da praça
            (f"coalesce((select s.marca_id from public.sites s where s.praca_id = {praca_sql} and s.marca_id = "
             f"{(f'(select id from public.marcas where nome_curto = {q(marca_dica)} and empresa_id = {emp})' if marca_dica else marca_hist_sql if historico else marca)}), "
             f"(select s.marca_id from public.sites s join public.marcas m on m.id = s.marca_id where s.praca_id = {praca_sql} order by m.ordem limit 1))"), q('whatsapp'), q(o['data']), q('12:00'), q(o.get('cliente') or 'Sem nome'),
            q(cli['telefone'] if cli else None), q(cli.get('cep') if cli else None), q(cli.get('logradouro') if cli else None),
            q(cli.get('numero') if cli else None), q(cli.get('complemento') if cli else None), q(cli.get('bairro') if cli else None),
            q(cli.get('cidade') if cli else None), q(cli.get('uf') if cli else None), q(problema), q(status),
            (q('Sem valor no sistema antigo (orçamento não aprovado)') if zerada and status == 'orcamento'
             else q(f'Cancelada no sistema antigo (valor R$ {vt:.2f})') if status == 'cancelado' else 'null'),
            q(resp) if status == 'terceirizado' else 'null', q(valor_terc), q(pct), q(obs), q(o['numero']), q(atend),
            q(f'sistema_antigo:{a.base}:{ano}'), cli_sql,
        ])
        rel[f'{praca} · {status}'] += 1
        rel[f'marca pela descrição ({marca_dica})'] += bool(marca_dica)
        rel['marca histórico (OS antiga sem marca)'] += historico
        rel['casou com a lista de clientes'] += bool(cli)
        if status == 'executado':
            pago = st not in ('pagamento pendente', 'aberto')
            itens = [i for i in o['itens'] if i['total']]
            soma = round(sum(i['total'] for i in itens), 2)
            if soma < vt:  # valor final maior que os itens: completa para bater com o sistema antigo
                itens.append({'desc': 'Diferença lançada no sistema antigo', 'q': 1, 'unit': round(vt - soma, 2), 'total': round(vt - soma, 2)})
                soma = vt
            desconto = round(soma - vt, 2) if itens else 0
            sub = soma if itens else vt
            linhas_itens = []
            for n, i in enumerate(itens):
                qq, uu = (i['q'], i['unit']) if round(i['q'] * i['unit'], 2) == round(i['total'], 2) else (1, i['total'])
                linhas_itens.append(f"({q(i['desc'][:500])}, {q(qq)}, {q(uu)}, {n})")
            cte_itens = ''
            if linhas_itens:
                cte_itens = (", it as (insert into public.os_itens (os_id, descricao, quantidade, valor_unitario, ordem) "
                             "select os.id, v.d, v.q, v.u, v.o from os, (values " + ', '.join(linhas_itens) + ") v(d, q, u, o) returning 1)")
            sql.append(
                f"with ch as (insert into public.chamados ({cols}) values ({vals}) returning id, tecnico_id, data_contato), "
                f"os as (insert into public.ordens_servico (chamado_id, data_execucao, tecnico_id, subtotal, desconto, status_pagamento, observacoes) "
                f"select id, data_contato, {tec_sql}, {q(sub)}, {q(desconto)}, {q('pago' if pago and vt > 0 else 'pendente')}, "
                f"{q('Importada do sistema antigo · OS ' + o['numero'])} from ch returning id){cte_itens} select 1;")
            valores[f'{ano} faturado (OS)'] += vt
        else:
            sql.append(f"insert into public.chamados ({cols}) values ({vals});")
            if status == 'terceirizado':
                valores[f'{ano} terceirizado (parte da empresa)'] += vt
            elif zerada:
                rel[f'OS zerada → {status}'] += 1
            else:
                valores[f'{ano} cancelado (fora do faturado)'] += vt
        valores[f'{ano} total do sistema antigo'] += vt

    # técnicos primeiro (as OS procuram por nome dentro da praça)
    tec_sql_lista = [
        f"insert into public.tecnicos (empresa_id, praca_id, nome) select {emp}, p.id, {q(nome)} from public.pracas p "
        f"where p.empresa_id = {emp} and p.nome = {q(praca)} and not exists (select 1 from public.tecnicos t where t.empresa_id = {emp} "
        f"and t.praca_id = p.id and public.normaliza_texto(t.nome) = public.normaliza_texto({q(nome)}));"
        for praca, nome in sorted(tecnicos)
    ]
    corpo = sql[:fim_cabecalho] + tec_sql_lista + sql[fim_cabecalho:]
    corpo.append('commit;')
    open(a.saida, 'w', encoding='utf-8').write('\n'.join(corpo) + '\n')

    print(f'✔ {a.saida}: {len(ordens)} OS, {len(clientes)} clientes, {len(tecnicos)} técnicos', file=sys.stderr)
    for k, v in sorted(rel.items()):
        print(f'   {k}: {v}', file=sys.stderr)
    for k, v in sorted(valores.items()):
        print(f'   {k}: R$ {v:,.2f}'.replace(',', 'X').replace('.', ',').replace('X', '.'), file=sys.stderr)
    print('   técnicos: ' + ', '.join(f'{n} ({p})' for p, n in sorted(tecnicos)), file=sys.stderr)


if __name__ == '__main__':
    main()
