// Nimbus REST resource: POST /v1/tech/batches/{batchId}/cancel (Bulk Imaging: Cancel Batch). Signed-in Nimbus Technician, checked in IntuneImagingBatch.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('batchCancel', request, response);
})(request, response);
