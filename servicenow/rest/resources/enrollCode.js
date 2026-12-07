// Nimbus REST resource: POST /v1/tech/enroll/codes (Tech enrollment repair code). Signed-in Nimbus Technician or Nimbus Admin (checked again in IntuneImagingEnroll).
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('enrollCode', request, response);
})(request, response);
