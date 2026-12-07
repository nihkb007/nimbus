// Nimbus REST resource: POST /v1/tech/batches/{batchId}/jobs/{jobId}/cancel (Bulk Imaging: Cancel One). Signed-in Nimbus Technician, checked in IntuneImagingBatch.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('batchCancelOne', request, response);
})(request, response);
