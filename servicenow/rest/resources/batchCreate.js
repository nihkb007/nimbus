// Nimbus REST resource: POST /v1/tech/batches (Bulk Imaging: starts a batch of up to 100 devices under the technician's name). Signed-in Nimbus Technician, checked in IntuneImagingBatch.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('batchCreate', request, response);
})(request, response);
