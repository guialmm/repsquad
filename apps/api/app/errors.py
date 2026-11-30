"""Formato dos erros da API."""

from fastapi import Request, status
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse


async def validation_error_without_input(
    _request: Request, error: RequestValidationError
) -> JSONResponse:
    """422 com o campo errado (`loc`) e o motivo (`msg`), sem repetir o valor enviado.

    O padrão do FastAPI devolve o `input` de cada erro: numa senha curta, a própria senha;
    num campo faltando, o corpo inteiro. Isso iria parar em logs, prints e no app.
    """
    errors = [{k: v for k, v in e.items() if k != "input"} for e in error.errors()]
    return JSONResponse(
        status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
        content={"detail": jsonable_encoder(errors)},
    )
