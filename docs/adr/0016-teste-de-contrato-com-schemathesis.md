# 0016. Teste de contrato da API com Schemathesis

- **Data:** 2026-12-03
- **Status:** aceito
- **PR:** a definir (issue #32)

## Contexto

O app gera os tipos TypeScript a partir do `openapi.json` da API. Se a API devolve um status ou um corpo que o OpenAPI não descreve, o app quebra sem aviso. Os testes de integração só cobrem as entradas que alguém lembrou de escrever. Entradas estranhas (número gigante, texto com NUL, JSON quebrado) ficavam de fora.

Opções consideradas:
- **Schemathesis:** lê o OpenAPI e gera as requisições sozinho. Usa o Hypothesis, que o projeto já usa nos testes de propriedades, e roda dentro do `pytest`, com as fixtures de banco que já existem.
- **Dredd:** só testa os exemplos do OpenAPI e não gera entradas estranhas.
- **Escrever à mão:** dá muito trabalho e esquece justamente os casos que ninguém imaginou.

## Decisão

Usar o **Schemathesis** (só como dependência de desenvolvimento), num teste do `pytest` que só roda com `--contract`. No GitHub Actions, ele roda toda semana e sob demanda.

- **O que ele confere:** não ter 500, status documentado, `Content-Type` certo e corpo conforme o schema.
- **O que fica de fora:** as checagens que adivinham regra de negócio, por exemplo "dado válido pelo schema tem de dar 2xx". O e-mail `x@x.test` passa no `format: email` e é recusado de propósito, então essa checagem daria alarme falso.
- **Respostas comuns:** o 401 (rotas que aceitam o token) e o 400 (corpo que não é JSON) entram no OpenAPI num lugar só, em `app/openapi_responses.py`. O 404 continua declarado em cada rota, porque a mensagem muda de uma rota para outra.

## Consequências

- O teste já achou dois erros 500 reais:
  - página gigante na busca de exercícios;
  - caractere NUL no `q`.
- Também achou 401, 404 e 400 que a API devolvia sem documentar. Agora o app recebe tipos com esses status.
- Rota nova que devolve um status sem `responses=` faz o teste da semana falhar. A correção é declarar o status na rota.
- É lento e não roda a cada PR. Uma falha pode levar até uma semana para aparecer, a não ser que alguém rode na mão: o `docs/TESTES.md` explica como.
- As entradas são sorteadas (Hypothesis), então uma falha rara pode aparecer numa semana e não na outra. Quando aparecer, vira um teste de integração fixo.
