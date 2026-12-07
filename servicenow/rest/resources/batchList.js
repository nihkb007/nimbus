// Nimbus REST resource: GET /v1/tech/batches (Bulk Imaging: the newest batches). Signed-in Nimbus Technician, checked in IntuneImagingBatch.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('batchList', request, response);
})(request, response);
