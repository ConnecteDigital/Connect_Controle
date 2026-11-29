# Connect Controle

Sistema de chamados da rede **SOS Desentupidora / Desentope Rápido**. Substitui a
planilha diária das atendentes: cada contato vira um chamado na hora, segue um
funil até a ordem de serviço, e o gestor acompanha todas as praças em tempo real.

- **Lógica** herdada do Connect Financeiro (sistema de chamados que já roda).
- **Visual** inspirado no Connect Financeiro 1 (preto, laranja e branco + tema escuro).

## Stack

Next.js 16 (App Router) · React 19 · TypeScript · Tailwind 4 · Supabase (Postgres + Auth + RLS) · Vitest.

> Next 16 tem mudanças de API (ex.: o middleware é `src/proxy.ts`). Antes de usar
> uma API do Next, consulte `node_modules/next/dist/docs/`.

## Modelo

```
empresa (SOS) ─┬─ marcas: SOS Desentupidora · Desentope Rápido
               ├─ praças: Rio, Petrópolis, Vila Velha (ES), Cuiabá, Juiz de Fora, João Pessoa, Interior de SP
               │     └─ sites = praça × marca, cada um com seu telefone (Interior de SP: só SOS)
               │     └─ regiões (só Rio: Zona Sul/Norte/Oeste/Baixada — organização interna, fora dos relatórios)
               ├─ técnicos (praça, % de comissão, link do grupo de WhatsApp)
               ├─ clientes (um por telefone — chave da detecção de duplicado; podem ser "negativados")
               └─ chamados ─── ordem de serviço (itens, pagamento, comissão)
```

**Funil do chamado**

```
CHAMADO ──► AGENDADO ──► NO LOCAL ──► EXECUTADO (OS)
   │            │  [romaneio]  └──► ORÇAMENTO (passou preço, não fechou)
   │            └──► CANCELADO (motivo)
   ├──► ORÇAMENTO
   └──► TERCEIRIZADO (passado a parceiro)
```

**Regras que moram no banco** (`supabase/migrations/0001_estrutura.sql`):

| Regra | Onde |
|---|---|
| Numeração `CH-000001` / `OS-000001` por empresa | triggers + `proxima_sequencia` |
| Turno pela data/hora do contato: comercial · noite · fim de semana (editável) | `turno_de` (horário em `empresas.config.horario_comercial`) |
| Região do Rio pelo bairro/cidade (editável) | `regiao_do_endereco` + `regiao_regras` |
| Cliente reaproveitado pelo telefone; ficha com chamados em toda a rede | `criar_chamado`, `buscar_por_telefone` |
| Histórico de quem criou/mudou o quê | `chamado_historico` (trigger) |
| Atendente edita qualquer chamado, mas só exclui o que ela criou; gestor vê a lixeira | trigger + `excluir_chamado` / `restaurar_chamado` |
| Totais da OS, status de pagamento e comissão do técnico | triggers da OS |
| Faturamento, ticket médio, conversão por praça × marca (única fórmula) | `resumo_pracas` |
| Rankings: atendente, técnico, praça, marca, serviço | `ranking` |
| Isolamento por empresa; cadastros só gestor | RLS |

**Contexto da atendente:** no topo ela escolhe *praça → site* (ex.: Rio → SOS) e vê só
aquilo; troca quando quiser (sábado 3 atendentes cobrem o Brasil). Fica num cookie
(`src/lib/contexto.ts`). É filtro de tela — a segurança é por empresa.

## Pastas

```
supabase/
  migrations/0001_estrutura.sql   esquema completo (tabelas, triggers, RPCs, RLS)
  seed/0001_sos.sql               empresa, marcas, praças/telefones, zonas do Rio, motivos, catálogo
  tests/01_regras.sql             testes de regras e permissões
  admin/criar_usuario.sql         liga usuário do Auth à empresa/papel
scripts/
  db-test.sh                      Postgres local imitando o Supabase + testes
  importar_planilha.py            planilha da praça → SQL de importação
  conferir_importacao.sql         conferência pós-importação
src/
  lib/types.ts                    tipos das tabelas
  lib/domain/                     regras puras (telefone, turno, funil, romaneio, texto da OS, dinheiro, CEP, período) + testes
  lib/db/                         acesso a dados (chamados, OS, clientes, cadastros, painel)
  lib/sessao.ts, lib/contexto.ts  usuário logado e praça/site atual
  app/actions/                    server actions (sempre checam login)
```

## Rodar

```bash
npm install
cp .env.example .env.local   # URL e anon key do projeto Supabase
npm run dev
npm test                     # regras em TypeScript
npm run db:test              # banco num Postgres local (precisa do PostgreSQL 16)
```

## Subir o banco no Supabase

1. SQL Editor → rodar `supabase/migrations/0001_estrutura.sql`.
2. Rodar `supabase/seed/0001_sos.sql`.
3. Authentication → Users → *Add user* (Auto Confirm) para cada pessoa; depois
   `supabase/admin/criar_usuario.sql` com nome e papel (`atendente`, `gestor`, `admin`).

## Importar a planilha de uma praça

```bash
pip install openpyxl
python3 scripts/importar_planilha.py RIO_DE_JANEIRO.xlsx --praca "Rio de Janeiro" -o import_rio.sql
```

Rodar o `.sql` gerado no SQL Editor. Ele é re-executável (apaga a importação anterior
daquela praça). **Não versione** a planilha nem o `.sql` gerado: têm dados de clientes.

Conversões: ver o cabeçalho do script. Pontos que valem saber:
- planilha não tem telefone → chamados importados não entram na detecção de duplicado;
- `ERRO` vira cancelado com motivo "Erro"; `DESLOCAMENTO` vira orçamento; `AGUARDANDO` vira chamado;
- `EXECUTADO` com valor gera a OS (marcada como paga); sem valor fica executado sem OS;
- empresa vazia usa `--marca-padrao` (padrão: Rápido) e fica anotado na observação.

## A confirmar com o cliente

- Horário comercial (hoje: seg–sex 08h–18h; fora = noite; sáb/dom = fim de semana).
- Texto do romaneio que já usam (hoje há um modelo provisório em `src/lib/domain/romaneio.ts`).
- Telefone da SOS no interior de SP; atendentes das outras praças.
- O que é a aba "iphone" da planilha do Rio.
