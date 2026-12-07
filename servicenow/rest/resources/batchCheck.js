// Nimbus REST resource: POST /v1/tech/batches/check (Bulk Imaging: Check the List rows for serials, nothing saved). Signed-in Nimbus Technician, checked in IntuneImagingBatch.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('batchCheck', request, response);
})(request, response);
