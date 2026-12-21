---
description: Usar cuando pregunten por facturas por pagar, vencimientos, saldos o abonos a proveedores.
---

# Cuentas por pagar

1. Si hay un número de factura o un proveedor, llamá `search_payables`.
2. Si ya tenés el id, llamá `get_payable` para el saldo y los abonos.
3. El saldo sale de `balanceDueLabel`. No restes a mano si la herramienta ya lo trajo.
4. Si preguntan por lo vencido, usá `overdueOnly: true`.
