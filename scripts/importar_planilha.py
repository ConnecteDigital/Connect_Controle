#!/usr/bin/env python3
"""
Importa a planilha de atendimentos de uma praça para o Connect Controle.

Gera um arquivo .sql para rodar no SQL Editor do Supabase (como postgres,
que ignora RLS). É re-executável: apaga antes o que já foi importado da
mesma praça (origem_importacao 'planilha:%').

Uso:
  python3 scripts/importar_planilha.py RIO_DE_JANEIRO.xlsx --praca "Rio de Janeiro" -o import_rio.sql
  (opcional) --desde 2026-09-01  --marca-padrao Rápido

Regras de conversão (combinadas com o cliente):
  STATUS        CHAMADO→chamado · ORÇAMENTO/DESLOCAMENTO→orcamento · AGENDADO→agendado
                FOI ATÉ O LOCAL→no_local · EXECUTADO→executado (+ OS com o VALOR)
                CANCELADO→cancelado · ERRO→cancelado (motivo "Erro") · TERCEIRIZADO→terceirizado
                AGUARDANDO/vazio→chamado
  EMPRESA       SOS→SOS · RAPIDO→Rápido · vazio/outro→--marca-padrao (anotado na observação)
  HORARIO       COMERCIAL→comercial · FINAL DE SEMANA→fim_de_semana · ANOITE→noite (turno manual)
  CIDADE        no Rio é o bairro; cidades conhecidas (Niterói, Caxias...) vão para "cidade"
  Aba           SUL/NORTE/OESTE/BAIXADA definem a região (só Rio); aba "iphone" não tem região
  CLIENTES NEGATIVOS → clientes marcados como negativados (telefone extraído da observação)

Linhas de resumo/total e linhas sem cliente são ignoradas. Um relatório do que
foi convertido sai no stderr.
"""
import argparse
import collections
import datetime as dt
import re
import sys
import unicodedata

try:
    import openpyxl
except ImportError:  # pragma: no cover
    sys.exit('Instale: pip install openpyxl')


def norm(s):
    s = unicodedata.normalize('NFD', str(s or '')).encode('ascii', 'ignore').decode().upper().strip()
    return ' '.join(s.split())


def titulo(s):
    s = ' '.join(str(s or '').split())
    if not s:
        return None
    pequenas = {'de', 'da', 'do', 'das', 'dos', 'e'}
    return ' '.join(w.lower() if i and w.lower() in pequenas else w.capitalize() for i, w in enumerate(s.lower().split()))


def q(v):
    """Literal SQL."""
    if v is None:
        return 'null'
    if isinstance(v, bool):
        return 'true' if v else 'false'
    if isinstance(v, (int, float)):
        return repr(v)
    return "'" + str(v).replace("'", "''") + "'"


STATUS = {
    'CHAMADO': 'chamado', 'ORCAMENTO': 'orcamento', 'DESLOCAMENTO': 'orcamento', 'AGENDADO': 'agendado',
    'FOI ATE O LOCAL': 'no_local', 'EXECUTADO': 'executado', 'CANCELADO': 'cancelado', 'ERRO': 'cancelado',
    'TERCEIRIZADO': 'terceirizado', 'AGUARDANDO': 'chamado', '': 'chamado',
}
TURNO = {'COMERCIAL': 'comercial', 'FINAL DE SEMANA': 'fim_de_semana', 'ANOITE': 'noite', 'A NOITE': 'noite', 'NOITE': 'noite'}
REGIAO_ABA = {'SUL': 'Zona Sul', 'NORTE': 'Zona Norte', 'OESTE': 'Zona Oeste', 'BAIXADA': 'Baixada'}
# nome como aparece → nome único (variações de digitação)
ALIAS_ATENDENTE = {'MARCELLY': 'Marcely', 'MARCELY': 'Marcely'}
ALIAS_TECNICO = {'MAYKY': 'Mayck', 'MAYCK': 'Mayck'}
CIDADES_RJ = {norm(c): c for c in [
    'Niterói', 'São Gonçalo', 'Maricá', 'Itaboraí', 'Duque de Caxias', 'Nova Iguaçu', 'São João de Meriti',
    'Belford Roxo', 'Nilópolis', 'Mesquita', 'Queimados', 'Japeri', 'Magé', 'Seropédica', 'Itaguaí',
    'Paracambi', 'Guapimirim', 'Petrópolis', 'Volta Redonda', 'Búzios', 'Vassouras']}
CIDADES_RJ[norm('Meriti')] = 'São João de Meriti'
CIDADES_RJ[norm('Duque de Caixias')] = 'Duque de Caxias'
CIDADES_PRACA = {
    'Rio de Janeiro': [],  # no Rio a coluna CIDADE é o bairro (cidades em CIDADES_RJ)
    'Petrópolis': ['Petrópolis'],
    'Grande Vitória': ['Vila Velha', 'Vitória', 'Serra', 'Cariacica'],
    'Cuiabá': ['Cuiabá', 'Várzea Grande'],
    'Juiz de Fora': ['Juiz de Fora'],
    'João Pessoa': ['João Pessoa'],
    'Interior de SP': ['Bauru', 'Marília', 'Lençóis Paulista'],
}
# Planilha do Rio também tem os chamados de Petrópolis (na aba Baixada):
# essas linhas vão para a praça Petrópolis.
DESVIO_PETROPOLIS = {'PETROPOLIS', 'ITAIPAVA', 'CORREAS', 'CORREIAS', 'VALPARAISO', 'BINGEN', 'QUITANDINHA',
                     'CASCATINHA', 'NOGUEIRA', 'ARARAS', 'PEDRO DO RIO', 'MOSELA', 'ALTO DA SERRA'}
# valores que só dizem o estado/praça (não são bairro)
GENERICOS = {'ESPIRITO SANTO', 'ES', 'GRANDE VITORIA', 'MT', 'MG', 'PB', 'SP', 'RJ'}
IGNORAR_ATENDENTE = {'RESUMO GERAL', 'EXECUTADOS', 'ORCAMENTOS', 'CANCELADOS', 'ERROS', 'CHAMADOS', 'AGENDADOS',
                     'DESLOCAMENTO', 'TERCEIRIZADO', 'FOI ATE O LOCAL', 'TOTAL DE CONTATOS', 'AGUARDANDO', 'TOTAL'}
LIXO_LOCAL = {'?', '-', '???', 'IPHONE', 'RIO DE JANEIRO', 'PIA DA COZINHA', 'RALO DO BANHEIRO', 'CAIXA DE ESGOTO',
              'CAIXA DE PASSAGEM', 'RALO FLUVIAL', 'TANQUE', 'NORTE', 'OESTE', 'CUIABA'}


def data_valida(v, minimo, maximo):
    if isinstance(v, dt.datetime):
        d = v.date()
    elif isinstance(v, str):
        m = re.match(r'(\d{1,2})/(\d{1,2})/?(\d{2,4})', v.strip())
        if not m:
            return None
        dia, mes, ano = int(m[1]), int(m[2]), int(m[3])
        if ano < 2020 or ano > maximo.year:
            ano = maximo.year if mes <= maximo.month else maximo.year - 1
        try:
            d = dt.date(ano, mes, dia)
        except ValueError:
            return None
    else:
        return None
    if d > maximo:  # ano digitado errado (2029, 2062...)
        try:
            d = d.replace(year=maximo.year)
        except ValueError:
            return None
    return d if minimo <= d <= maximo else None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('arquivo')
    ap.add_argument('--praca', required=True)
    ap.add_argument('-o', '--saida', required=True)
    ap.add_argument('--desde', default='2026-01-01')
    ap.add_argument('--ate', default=dt.date.today().isoformat())
    ap.add_argument('--marca-padrao', default=None, help='marca quando EMPRESA vier vazia (padrão: a mais comum na planilha)')
    ap.add_argument('--empresa', default='sos-desentupidora', help='slug da empresa')
    a = ap.parse_args()

    minimo, maximo = dt.date.fromisoformat(a.desde), dt.date.fromisoformat(a.ate)
    wb = openpyxl.load_workbook(a.arquivo, read_only=True, data_only=True)
    rel = collections.Counter()
    tecnicos = {}
    chamados = []
    negativos = []

    for ws in wb.worksheets:
        aba = norm(ws.title)
        rows = list(ws.iter_rows(values_only=True))
        if not rows:
            continue
        hdr = [norm(h) for h in rows[0]]
        if hdr and hdr[0] in ('', ',', 'COLUNA 1'):
            hdr[0] = 'ATENDENTE'
        if 'SERVICO' not in hdr and len(hdr) > 8 and hdr[8] and hdr[8] not in ('OBSERVACOES',):
            hdr[8] = 'SERVICO'  # ES/setembro: título da coluna virou "CAIXA DE GORDURA"
        col = {}
        for i, h in enumerate(hdr):
            if h and h not in col:
                col[h] = i

        def g(r, nome):
            i = col.get(nome)
            return r[i] if i is not None and i < len(r) else None

        if aba in ('CLIENTES NEGATIVOS', 'NEGATIVOS'):
            for r in rows[1:]:
                nome = titulo(g(r, 'CLIENTE'))
                if not nome:
                    continue
                obs = str(g(r, 'OBSERVACOES') or '')
                tel = re.search(r'\(?\d{2}\)?\s*9?\d{4}[-\s]?\d{4}', obs)
                negativos.append({'nome': nome, 'telefone': tel.group(0) if tel else None,
                                  'bairro': titulo(g(r, 'CIDADE')), 'motivo': obs.strip() or 'Cliente negativo (planilha)'})
                rel['negativos'] += 1
            continue

        regiao = None
        if a.praca == 'Rio de Janeiro':
            for k, v in REGIAO_ABA.items():
                if k in aba:
                    regiao = v

        for r in rows[1:]:
            if not any(c not in (None, '') for c in r):
                continue
            at = norm(g(r, 'ATENDENTE'))
            cliente = titulo(g(r, 'CLIENTE'))
            if at in IGNORAR_ATENDENTE or not cliente:
                rel['ignorada (resumo/sem cliente)'] += 1
                continue
            data = data_valida(g(r, 'DATA'), minimo, maximo)
            if not data:
                rel['ignorada (data inválida/fora do período)'] += 1
                continue

            st_txt = norm(g(r, 'STATUS'))
            status = STATUS.get(st_txt)
            if status is None:
                rel[f'status desconhecido {st_txt!r} → chamado'] += 1
                status = 'chamado'
            obs = ' '.join(str(g(r, 'OBSERVACOES') or '').split()) or None
            motivo_obs = None
            if st_txt == 'ERRO':
                motivo_obs = 'Erro' + (f': {obs}' if obs else '')
            elif status == 'cancelado' and obs:
                motivo_obs = obs

            emp = norm(g(r, 'EMPRESA'))
            if emp.startswith('SOS'):
                marca = 'SOS'
            elif emp.startswith('RAPIDO') or emp.startswith('DESENTOPE'):
                marca = 'Rápido'
            else:
                marca = None  # preenchida depois com a marca padrão
                obs = ' · '.join(filter(None, [obs, f'[importação: empresa "{emp or "vazia"}"]']))
                rel['empresa vazia/outra → marca padrão'] += 1

            local = norm(g(r, 'CIDADE'))
            praca_linha = a.praca
            if a.praca == 'Rio de Janeiro' and local in DESVIO_PETROPOLIS and 'SUL' not in aba:
                praca_linha = 'Petrópolis'
                rel['desviada do Rio para Petrópolis'] += 1
            local = re.sub(r'\s*-\s*[A-Z]{2}$', '', local).strip()  # "VILA VELHA - ES"
            cidades = {norm(c): c for c in CIDADES_PRACA.get(a.praca, [])}
            bairro = None
            cidade = (CIDADES_PRACA.get(a.praca) or [a.praca])[0] if a.praca != 'Interior de SP' else None
            if a.praca == 'Grande Vitória':
                cidade = None  # 4 cidades: só preenche quando a planilha diz qual
            if local in cidades:
                cidade = cidades[local]
            elif a.praca == 'Rio de Janeiro' and local in CIDADES_RJ:
                cidade = CIDADES_RJ[local]
            if praca_linha == 'Petrópolis':
                cidade, bairro = 'Petrópolis', (titulo(g(r, 'CIDADE')) if local != 'PETROPOLIS' else None)
            elif local and local not in LIXO_LOCAL and local not in GENERICOS and norm(a.praca) != local \
                    and not local.startswith('ZONA') and not local.startswith('BAIXADA'):
                bairro = titulo(g(r, 'CIDADE'))

            tec = norm(g(r, 'TECNICO'))
            tec_nome = ALIAS_TECNICO.get(tec, titulo(tec)) if tec else None
            if tec_nome:
                tecnicos[norm(tec_nome)] = tec_nome

            valor = g(r, 'VALOR')
            valor = float(valor) if isinstance(valor, (int, float)) and valor > 0 else None
            if status == 'executado' and not valor:
                rel['executado sem valor (fica sem OS)'] += 1

            canal_txt = norm(g(r, 'TIPO DE CONTATO'))
            turno = TURNO.get(norm(g(r, 'HORARIO')))
            servico = norm(g(r, 'SERVICO'))
            os_leg = str(g(r, 'O.S') or '').strip()

            chamados.append({
                'praca': praca_linha,
                'marca': marca, 'regiao': regiao if praca_linha == a.praca else None, 'data': data.isoformat(),
                'canal': 'ligacao' if canal_txt.startswith('LIGA') else 'whatsapp',
                'turno': turno, 'nome': cliente, 'bairro': bairro, 'cidade': cidade,
                'problema': titulo(g(r, 'SERVICO')) if servico and servico not in ('?', 'NONE') else None,
                'status': status, 'motivo_obs': motivo_obs, 'tecnico': tec_nome, 'valor': valor,
                'obs': obs, 'os_legado': os_leg if os_leg not in ('', '-', 'None') else None,
                'atendente': ALIAS_ATENDENTE.get(at, titulo(at)) if at else None,
                'pos_venda': g(r, 'POS VENDA') is True, 'aba': ws.title.strip(),
            })
            rel[f'status {status}'] += 1

    contagem = collections.Counter(c['marca'] for c in chamados if c['marca'])
    padrao = a.marca_padrao or (contagem.most_common(1)[0][0] if contagem else 'SOS')
    if a.praca == 'Interior de SP':
        padrao = 'SOS'
    for c in chamados:
        c['marca'] = c['marca'] or padrao
        rel[f"marca {c['marca']}"] += 1
    rel[f'marca padrão usada: {padrao}'] += 1

    emp = f"(select id from public.empresas where slug = {q(a.empresa)})"
    praca = f"(select id from public.pracas where nome = {q(a.praca)} and empresa_id = {emp})"
    out = [
        f'-- Importação da planilha "{a.arquivo}" para a praça {a.praca}',
        f'-- {len(chamados)} chamados, {len(tecnicos)} técnicos, {len(negativos)} clientes negativos',
        'begin;',
        '-- re-executável: remove a importação anterior desta praça',
    ]
    for nome_praca in sorted({c['praca'] for c in chamados} | {a.praca}):
        out.append(f"delete from public.chamados where origem_importacao like 'planilha:%' and praca_id = "
                   f"(select id from public.pracas where nome = {q(nome_praca)} and empresa_id = {emp});")
    for nome in sorted(tecnicos.values()):
        out.append(
            f"insert into public.tecnicos (empresa_id, praca_id, nome) select {emp}, {praca}, {q(nome)} "
            f"where not exists (select 1 from public.tecnicos where empresa_id = {emp} and public.normaliza_texto(nome) = public.normaliza_texto({q(nome)}));"
        )
    for n in negativos:
        out.append(
            "insert into public.clientes (empresa_id, nome, telefone, bairro, cidade, negativado, motivo_negativo) "
            f"values ({emp}, {q(n['nome'])}, {q(n['telefone'])}, {q(n['bairro'])}, {q(a.praca)}, true, {q(n['motivo'])}) on conflict do nothing;"
        )
    for c in chamados:
        praca = f"(select id from public.pracas where nome = {q(c['praca'])} and empresa_id = {emp})"
        marca = f"(select id from public.marcas where nome_curto = {q(c['marca'])} and empresa_id = {emp})"
        tec = (f"(select id from public.tecnicos where empresa_id = {emp} and public.normaliza_texto(nome) = public.normaliza_texto({q(c['tecnico'])}) limit 1)"
               if c['tecnico'] else 'null')
        regiao = (f"(select id from public.regioes where praca_id = {praca} and nome = {q(c['regiao'])})" if c['regiao'] else 'null')
        cols = ('empresa_id, praca_id, marca_id, regiao_id, regiao_manual, canal, data_contato, hora_contato, turno, turno_manual, '
                'nome_contato, bairro, cidade, problema, status, motivo_obs, agendado_data, tecnico_id, valor_terceirizado, observacoes, '
                'pos_venda, os_legado, atendente_id, atendente_nome, origem_importacao')
        vals = ', '.join([
            emp, praca, marca, regiao, q(c['regiao'] is not None), q(c['canal']), q(c['data']), "'12:00'",
            q(c['turno']), q(c['turno'] is not None), q(c['nome']), q(c['bairro']), q(c['cidade']), q(c['problema']),
            q(c['status']), q(c['motivo_obs']), q(c['data']) if c['status'] == 'agendado' else 'null', tec,
            q(c['valor']) if c['status'] == 'terceirizado' else 'null', q(c['obs']),
            q(c['pos_venda']), q(c['os_legado']), 'null', q(c['atendente']), q('planilha:' + c['aba']),
        ])
        if c['status'] == 'executado' and c['valor']:
            out.append(
                f"with ch as (insert into public.chamados ({cols}) values ({vals}) returning id, tecnico_id, data_contato) "
                "insert into public.ordens_servico (chamado_id, data_execucao, tecnico_id, subtotal, status_pagamento, observacoes) "
                f"select id, data_contato, tecnico_id, {q(c['valor'])}, 'pago', 'Importado da planilha' from ch;"
            )
        else:
            out.append(f"insert into public.chamados ({cols}) values ({vals});")
    out.append('commit;')

    with open(a.saida, 'w', encoding='utf-8') as f:
        f.write('\n'.join(out) + '\n')

    print(f'✔ {a.saida}: {len(chamados)} chamados, {len(tecnicos)} técnicos, {len(negativos)} negativos', file=sys.stderr)
    for k, v in sorted(rel.items()):
        print(f'   {k}: {v}', file=sys.stderr)


if __name__ == '__main__':
    main()
