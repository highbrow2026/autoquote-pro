const { app } = require('@azure/functions');
const sql = require('mssql');

app.http('quotesDelete', {
  methods: ['DELETE'],
  authLevel: 'anonymous',
  route: 'quotes/{id}',
  handler: async (request, context) => {
    try {
      const id = request.params.id;
      await sql.connect(process.env.SQL_CONNECTION_STRING);
      const r = new sql.Request();
      r.input('id', sql.NVarChar(50), id);
      await r.query('DELETE FROM Quotes WHERE Id = @id');
      return { jsonBody: { ok: true } };
    } catch (e) {
      context.error(e);
      return { status: 500, jsonBody: { error: e.message } };
    }
  }
});
