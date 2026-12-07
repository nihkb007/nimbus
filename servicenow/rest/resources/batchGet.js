// Nimbus REST resource: GET /v1/tech/batches/{batchId} (Bulk Imaging: the live batch page). Signed-in Nimbus Technician, checked in IntuneImagingBatch.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('batchGet', request, response);
})(request, response);
