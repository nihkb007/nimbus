// Nimbus REST resource: POST /v1/tech/batches/excel (Bulk Imaging: reads the serial column of an .xlsx with GlideExcelParser and checks it). Signed-in Nimbus Technician, checked in IntuneImagingBatch.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('batchExcel', request, response);
})(request, response);
