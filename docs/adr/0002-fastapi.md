# 0002. API em Python com FastAPI

- **Data:** 2026-11-24
- **Status:** aceito
- **Fonte:** documento de design, seção 4

## Contexto

O app precisa de uma API para contas, rotinas, treinos e recordes. Opções consideradas:

- Node.js + TypeScript: uma linguagem só no projeto, mas o time preferiu Python.
- Django REST: admin, autenticação e ORM prontos, mas pesado; boa parte ficaria sem uso
  numa API que só atende o app.
- FastAPI: leve, moderno e gera a documentação (OpenAPI/Swagger) sozinho.

## Decisão

API em **Python 3.12 com FastAPI**, **SQLAlchemy 2** para o banco e **Alembic** para as
migrações, com dependências gerenciadas pelo **uv**.

## Consequências

- O `openapi.json` sai do próprio código, e os tipos TypeScript do app são gerados dele
  (`npm run gen:api`). Se a API muda, os dois arquivos vão no mesmo PR, e o CI confere.
- A documentação interativa fica em `/docs`, útil para testar sem a tela pronta.
- O projeto tem duas linguagens (Python e TypeScript), com lint e testes de cada lado.
- Migração do Alembic vai em PR próprio, para os três não brigarem por schema.
