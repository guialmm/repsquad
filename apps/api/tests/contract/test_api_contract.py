"""Teste de contrato (#32): a API cumpre o próprio OpenAPI e não devolve 500.

O Schemathesis lê o `/openapi.json` e gera muitas requisições para cada endpoint,
válidas e estranhas. Para cada resposta, ele confere se: não é erro 500, o status está
documentado, o Content-Type está certo e o corpo bate com o schema.

É lento, então só roda com `--contract`; o CI roda toda semana (contrato.yml).
"""

import pytest
import schemathesis
from hypothesis import HealthCheck, settings
from schemathesis.checks import (
    content_type_conformance,
    not_a_server_error,
    response_schema_conformance,
    status_code_conformance,
)

from app.main import app
from app.security import create_access_token

schema = schemathesis.openapi.from_asgi("/openapi.json", app)

pytestmark = pytest.mark.contract

# As checagens pedidas na #32. Ficam de fora as que adivinham regras de negócio que o
# OpenAPI não descreve (ex.: "dado válido pelo schema tem de dar 2xx", mas o e-mail
# "x@x.test" passa no `format: email` e é recusado de propósito por ser domínio reservado).
CHECKS = [
    not_a_server_error,
    status_code_conformance,
    content_type_conformance,
    response_schema_conformance,
]


@pytest.fixture
def auth_headers(client, user) -> dict[str, str]:
    """Pede o `client` para a API usar a sessão do teste (tudo é desfeito no final)."""
    return {"Authorization": f"Bearer {create_access_token(user.id)}"}


@schema.parametrize()
@settings(
    max_examples=50,
    deadline=None,
    suppress_health_check=[HealthCheck.function_scoped_fixture, HealthCheck.too_slow],
)
def test_api_follows_its_openapi(case, auth_headers):
    case.call_and_validate(headers=auth_headers, checks=CHECKS)
