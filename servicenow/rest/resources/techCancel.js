// Nimbus REST resource: POST /v1/tech/jobs/{jobId}/cancel (cancel a job the device has not started). Signed-in Nimbus Technician, checked in IntuneImagingProcessor.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('techCancel', request, response);
})(request, response);
