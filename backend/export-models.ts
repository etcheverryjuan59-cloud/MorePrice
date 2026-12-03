// Reportes de exportación de MORE PRICE. Cada reporte usa los MISMOS datos que muestran los paneles:
// los movimientos son la fuente de verdad, y los saldos del panel deben poder reconstruirse desde ellos.

export type ReportColumn = { key: string; header: string; source: string; note: string };

export type ExportReport = {
  id: 'movimientos';
  title: string;
  filters: string[];
  columns: ReportColumn[];
};

export const EXPORT_REPORTS: ExportReport[] = [
  {
    id: 'movimientos',
    title: 'Reporte de movimientos',
    filters: ['evento (obligatorio)', 'rango de fechas (efectivo)', 'tipo: stock o caja (opcional)', 'producto o cuenta (opcional)'],
    columns: [
      { key: 'fecha', header: 'Fecha y hora', source: 'effective_at', note: 'Momento en que el movimiento tomó efecto, en zona horaria de Montevideo.' },
      { key: 'evento', header: 'Evento', source: 'events.name', note: 'Nombre del evento al que pertenece.' },
      { key: 'ambito', header: 'Ámbito', source: 'constante', note: 'STOCK o CAJA.' },
      { key: 'tipo', header: 'Tipo de operación', source: 'type', note: 'Por ejemplo VENTA, REPOSICION, COBRO, CARGA_INICIAL.' },
      { key: 'recurso', header: 'Producto o cuenta', source: 'products.name / accounts.name', note: 'Producto afectado en stock, o cuenta afectada en caja.' },
      { key: 'delta', header: 'Variación', source: 'quantity_delta / amount_delta', note: 'Positiva o negativa. Unidades en stock; importe en caja.' },
      { key: 'antes', header: 'Antes', source: 'quantity_before / balance_before', note: 'Saldo previo al movimiento.' },
      { key: 'despues', header: 'Después', source: 'quantity_after / balance_after', note: 'Saldo posterior al movimiento.' },
      { key: 'secuencia', header: 'Secuencia', source: 'sequence', note: 'Orden dentro del producto o la cuenta. Permite reconstruir el historial.' },
      { key: 'usuario', header: 'Usuario', source: 'users.display_name', note: 'Quién realizó la operación.' },
      { key: 'motivo', header: 'Motivo', source: 'reason', note: 'Motivo informado. Vacío si no se informó.' },
      { key: 'operacion', header: 'Operación', source: 'operation_id', note: 'Referencia a la operación de origen, para auditoría.' },
    ],
  },
];

export function getReport(id: string): ExportReport | undefined {
  return EXPORT_REPORTS.find(r => r.id === id);
}

// Encabezados del reporte en CSV (separador ';', BOM UTF-8, igual que las plantillas).
export function reportHeaderCsv(report: ExportReport): string {
  return '\uFEFF' + report.columns.map(c => c.header).join(';') + '\r\n';
}
